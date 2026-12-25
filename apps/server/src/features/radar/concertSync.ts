import {
  ArtistModel,
  ArtistSimilarityModel,
  RadarArtistModel,
  RadarEventModel,
  RadarIdentityModel,
  RadarSourceStateModel,
  UserModel,
} from "../../database/Models";
import { RadarSourceState } from "../../database/schemas/radar";
import { logger } from "../../tools/logger";
import { uniq, uniqBy } from "../../tools/misc";
import { EventDraft, mergeListings, rebuildEvent } from "./merge";
import { nameKey } from "./names";
import { distanceKm, Place, radarSettings, RadarSettings } from "./settings";
import { ConcertSource, SourceEvent, SourceFormatError } from "./sources";
import { addDays, toDay } from "./time";

const HOUR_MS = 60 * 60 * 1000;
/** Each source is asked at most once a day, also after a failure. */
const FETCH_INTERVAL_MS = 24 * HOUR_MS;
/**
 * A source that suddenly has much less than before has most likely changed
 * its page. Old events are better than none then.
 */
const MIN_REMAINING_SHARE = 0.2;
const MIN_EVENTS_TO_COMPARE = 10;
const MAX_ERROR_LENGTH = 300;

/** Users with a different place in the same city share the requests. */
export const sourceKey = (source: ConcertSource, place?: Place) =>
  source.perPlace && place
    ? `${source.id}:${place.latitude.toFixed(1)},${place.longitude.toFixed(1)}`
    : source.id;

/** Whether a source can have events near a place. */
export function isRelevant(
  source: ConcertSource,
  { place, radiusKm }: Pick<RadarSettings, "place" | "radiusKm">,
) {
  return (
    (source.isEnabled?.() ?? true) &&
    (!source.region || distanceKm(source.region, place)! <= radiusKm)
  );
}

/** Names that exist, to read line-ups. Not only the user's own artists. */
export async function getKnownNames() {
  const [artists, similar] = await Promise.all([
    ArtistModel.distinct("name"),
    ArtistSimilarityModel.distinct("edges.name"),
  ]);
  return new Set([...artists, ...similar].filter(Boolean).map(nameKey));
}

const getStoredEvents = (today: string) =>
  RadarEventModel.find({ lastDay: { $gte: today } }).lean<EventDraft[]>();

/**
 * The events that the answer can change: all upcoming ones, and those that it
 * names again. A postponed concert can get its new date after the old one.
 */
async function getEventsToMerge(
  { provider }: ConcertSource,
  answer: SourceEvent[],
  today: string,
) {
  const keys = answer.map(({ key }) => key);
  return RadarEventModel.find({
    $or: [
      { lastDay: { $gte: today } },
      { listings: { $elemMatch: { provider, key: { $in: keys } } } },
    ],
  }).lean<EventDraft[]>();
}

async function saveEvents(events: EventDraft[]) {
  if (events.length === 0) {
    return;
  }
  await RadarEventModel.bulkWrite(
    events.map(({ _id, ...event }) =>
      _id
        ? { replaceOne: { filter: { _id }, replacement: event } }
        : { insertOne: { document: event as any } },
    ),
    { ordered: false },
  );
}

function checkAnswer(
  source: ConcertSource,
  answer: SourceEvent[],
  stored: EventDraft[],
) {
  if (answer.length === 0 && !source.mayBeEmpty) {
    throw new SourceFormatError("No events found on the page");
  }
  if (!source.complete) {
    return;
  }
  const before = stored
    .flatMap((event) => event.listings)
    .filter(
      (listing) => listing.provider === source.provider && !listing.goneAt,
    ).length;
  if (
    before >= MIN_EVENTS_TO_COMPARE &&
    answer.length < before * MIN_REMAINING_SHARE
  ) {
    throw new SourceFormatError(
      `Only ${answer.length} events, there were ${before} before`,
    );
  }
}

/** Reads one source and stores its events. Never throws. */
export async function readSource(
  source: ConcertSource,
  {
    place,
    mbids,
    isKnown,
    now,
  }: {
    place?: Place;
    mbids: string[];
    isKnown: (key: string) => boolean;
    now: Date;
  },
) {
  const key = sourceKey(source, place);
  // Stored first, so that a crash does not lead to many requests.
  await RadarSourceStateModel.updateOne(
    { key },
    { $set: { attemptedAt: now } },
    { upsert: true },
  );
  // A concert of tonight is still upcoming in all time zones.
  const today = toDay(new Date(now.getTime() - 12 * HOUR_MS));
  try {
    const answer = uniqBy(
      (await source.fetch({ place, mbids, today })).filter(
        ({ day, endDay }) => (endDay ?? day) >= today,
      ),
      (event) => event.key,
    );
    const stored = await getEventsToMerge(source, answer, today);
    checkAnswer(
      source,
      answer,
      stored.filter(({ lastDay }) => lastDay >= today),
    );
    await saveEvents(
      mergeListings(stored, source, answer, { isKnown, today, now }),
    );
    await RadarSourceStateModel.updateOne(
      { key },
      {
        $set: { succeededAt: now, events: answer.length },
        $unset: { failingSince: 1, error: 1 },
      },
    );
    return { source: source.name, events: answer.length };
  } catch (e) {
    logger.warn(`Radar: could not read ${source.name}`, e);
    const error = String(e?.message ?? e).slice(0, MAX_ERROR_LENGTH);
    await RadarSourceStateModel.updateOne({ key }, { $set: { error } });
    await RadarSourceStateModel.updateOne(
      { key, failingSince: null },
      { $set: { failingSince: now } },
    );
    return { source: source.name, error };
  }
}

/** The IDs of all watched artists, those with the highest score first. */
async function getWatchedMbids() {
  const artists = await RadarArtistModel.find(
    { choice: { $ne: "muted" } },
    { artistId: 1 },
  )
    .sort({ score: -1 })
    .lean();
  const identities = await RadarIdentityModel.find(
    {
      artistId: { $in: artists.map(({ artistId }) => artistId) },
      mbid: { $exists: true },
    },
    { artistId: 1, mbid: 1 },
  ).lean();
  const mbids = new Map(
    identities.map(({ artistId, mbid }) => [artistId, mbid!]),
  );
  return uniq(artists.flatMap(({ artistId }) => mbids.get(artistId) ?? []));
}

const isDue = (state: RadarSourceState | undefined, now: Date) =>
  !state || now.getTime() - state.attemptedAt.getTime() >= FETCH_INTERVAL_MS;

/** Reads all sources that some user needs and that are due. */
export async function readConcertSources(
  sources: ConcertSource[],
  now = new Date(),
) {
  const users = await UserModel.find({}, { _id: 1 }).lean();
  const settings = await Promise.all(
    users.map(({ _id }) => radarSettings.get(_id.toString())),
  );
  const states = new Map(
    (await RadarSourceStateModel.find().lean()).map((state) => [
      state.key,
      state,
    ]),
  );
  const requests = uniqBy(
    sources.flatMap((source) =>
      settings
        .filter((entry) => isRelevant(source, entry))
        .map(({ place }) => ({
          source,
          place: source.perPlace ? place : undefined,
        })),
    ),
    ({ source, place }) => sourceKey(source, place),
  ).filter(({ source, place }) =>
    isDue(states.get(sourceKey(source, place)), now),
  );
  if (requests.length === 0) {
    return [];
  }

  const [names, mbids] = await Promise.all([
    getKnownNames(),
    getWatchedMbids(),
  ]);
  const isKnown = (key: string) => names.has(key);
  const results = [];
  for (const { source, place } of requests) {
    results.push(await readSource(source, { place, mbids, isKnown, now }));
  }
  await refreshLineUps(isKnown, now);
  return results;
}

/** Reads the titles again: new artists in the database are new names. */
async function refreshLineUps(isKnown: (key: string) => boolean, now: Date) {
  const events = await getStoredEvents(toDay(now));
  const keysOf = (event: EventDraft) =>
    event.artists.map(({ key }) => key).join();
  await saveEvents(
    events.flatMap((event) => {
      const next = rebuildEvent(event, isKnown, now);
      return keysOf(next) === keysOf(event) ? [] : [next];
    }),
  );
}

const KEEP_PAST_DAYS = 400;

/** Past events stay for a while, because they are in the user's calendar. */
export const removeOldEvents = (now = new Date()) =>
  RadarEventModel.deleteMany({
    lastDay: { $lt: addDays(toDay(now), -KEEP_PAST_DAYS) },
  });
