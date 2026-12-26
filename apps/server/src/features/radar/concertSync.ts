import {
  RadarArtistModel,
  RadarConcertModel,
  RadarIdentityModel,
  RadarMarkModel,
  RadarSearchModel,
  UserModel,
} from "../../database/Models";
import {
  EventChange,
  RadarConcert,
  RadarSearch,
} from "../../database/schemas/radar";
import { logger } from "../../tools/logger";
import { chunk, uniqBy } from "../../tools/misc";
import {
  EventQuery,
  FoundEvent,
  IDS_PER_REQUEST,
  jamBaseApi,
  Removal,
  RequestLimitError,
} from "./jambase";
import { distanceKm, Place, radarSettings, RadarSettings } from "./settings";
import { addDays, toDay } from "./time";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

type Kind = EventQuery["kind"];

/**
 * Concerts: the changes of each day, and everything from time to time, for
 * events that come into the 6 months that JamBase shows. Festivals are few,
 * so one request has all of them.
 */
const SCHEDULE: Record<Kind, { everyMs: number; allEveryMs: number }> = {
  concerts: { everyMs: 23 * HOUR_MS, allEveryMs: 14 * DAY_MS },
  festivals: { everyMs: 7 * DAY_MS, allEveryMs: 0 },
};
/** A search that failed starts again after this time. */
const RETRY_MS = 23 * HOUR_MS;
/** Users with a similar distance share the requests. */
const RADIUS_STEPS: Record<Kind, number[]> = {
  concerts: [25, 50, 100, 200, 300],
  festivals: [300, 600, 1000, 2000],
};
/** 4,000 events. The concerts of the next days come first. */
const MAX_PAGES = 40;
/** The server and JamBase can have different clocks. */
const OVERLAP_MS = 6 * HOUR_MS;
const MAX_ERROR_LENGTH = 300;
const MAX_CHANGES = 20;

export interface Search {
  key: string;
  kind: Kind;
  latitude: number;
  longitude: number;
  radiusKm: number;
}

function createSearch(kind: Kind, place: Place, distance: number): Search {
  // Two digits are about 1 km.
  const latitude = Number(place.latitude.toFixed(2));
  const longitude = Number(place.longitude.toFixed(2));
  const steps = RADIUS_STEPS[kind];
  const radiusKm = steps.find((step) => step >= distance) ?? steps.at(-1)!;
  return {
    key: `${kind}:${latitude},${longitude}:${radiusKm}`,
    kind,
    latitude,
    longitude,
    radiusKm,
  };
}

/** What has to be asked for one user. Nothing without a place. */
export function getSearches({
  place,
  radiusKm,
  festivalRadiusKm,
}: Pick<RadarSettings, "place" | "radiusKm" | "festivalRadiusKm">) {
  if (!place) {
    return [];
  }
  return [
    createSearch("concerts", place, radiusKm),
    // The concerts include the festivals of the same area.
    ...(festivalRadiusKm > radiusKm
      ? [createSearch("festivals", place, festivalRadiusKm)]
      : []),
  ];
}

function findChanges(before: RadarConcert, after: FoundEvent, at: Date) {
  const changes: EventChange[] = [];
  const add = (field: EventChange["field"], from?: string, to?: string) => {
    if (from && to && from !== to) {
      changes.push({ at, field, from, to });
    }
  };
  add("date", before.day, after.day);
  add("status", before.status, after.status);
  if (before.day === after.day) {
    add("time", before.time, after.time);
  }
  add("venue", before.venue, after.venue);
  return changes;
}

async function storeEvents(events: FoundEvent[], now: Date) {
  const stored = new Map(
    (
      await RadarConcertModel.find({
        key: { $in: events.map(({ key }) => key) },
      }).lean<RadarConcert[]>()
    ).map((event) => [event.key, event]),
  );
  await RadarConcertModel.bulkWrite(
    events.map(({ previousDay, ...event }) => {
      const old = stored.get(event.key);
      const moved: EventChange[] =
        previousDay && previousDay !== event.day
          ? [{ at: now, field: "date", from: previousDay, to: event.day }]
          : [];
      const changes = old ? findChanges(old, event, now) : moved;
      return {
        replaceOne: {
          filter: { key: event.key },
          replacement: {
            ...event,
            changes: [...(old?.changes ?? []), ...changes].slice(-MAX_CHANGES),
            firstSeenAt: old?.firstSeenAt ?? now,
            seenAt: now,
            updatedAt: old && changes.length === 0 ? old.updatedAt : now,
          },
          upsert: true,
        },
      };
    }),
    { ordered: false },
  );
}

/**
 * Deletes events that JamBase does not have any more. Those that somebody
 * wants to go to stay, with a note.
 */
async function removeEvents(events: Pick<RadarConcert, "_id">[], now: Date) {
  const ids = events.map(({ _id }) => _id);
  const marked = await RadarMarkModel.distinct("target", {
    target: { $in: ids },
    mark: { $in: ["going", "interested"] },
  });
  await RadarConcertModel.updateMany(
    { _id: { $in: marked }, goneAt: null },
    { $set: { goneAt: now, updatedAt: now } },
  );
  await RadarConcertModel.deleteMany({ _id: { $in: ids, $nin: marked } });
}

/** JamBase had the event twice, and `key` was the wrong one. */
async function mergeEvent(key: string, mergedInto: string) {
  const [old, next] = await Promise.all([
    RadarConcertModel.findOne({ key }).lean(),
    RadarConcertModel.findOne({ key: mergedInto }).lean(),
  ]);
  if (!old) {
    return;
  }
  if (!next) {
    await RadarConcertModel.updateOne(
      { _id: old._id },
      { $set: { key: mergedInto } },
    );
    return;
  }
  for (const mark of await RadarMarkModel.find({ target: old._id }).lean()) {
    await RadarMarkModel.updateOne(
      { owner: mark.owner, target: next._id },
      { $setOnInsert: { mark: mark.mark, createdAt: mark.createdAt } },
      { upsert: true },
    );
  }
  await RadarMarkModel.deleteMany({ target: old._id });
  await RadarConcertModel.deleteOne({ _id: old._id });
}

async function applyRemovals(removals: Removal[], now: Date) {
  for (const { identifier, mergedInto } of removals) {
    if (mergedInto) {
      await mergeEvent(identifier, mergedInto);
    }
  }
  const keys = removals
    .filter(({ mergedInto }) => !mergedInto)
    .map(({ identifier }) => identifier);
  if (keys.length > 0) {
    await removeEvents(
      await RadarConcertModel.find({ key: { $in: keys } }, { _id: 1 }).lean(),
      now,
    );
  }
}

/** After all pages: events of the area that were not on any of them. */
async function removeMissing(search: Search, lastDay: string, now: Date) {
  const today = toDay(new Date(now.getTime() - DAY_MS));
  const candidates = await RadarConcertModel.find({
    seenAt: { $lt: now },
    // Of the last day, maybe not all events were read.
    day: { $gt: today, $lt: lastDay },
    ...(search.kind === "festivals" ? { festival: true } : {}),
  }).lean<RadarConcert[]>();
  await removeEvents(
    // At the edge, the two calculations of the distance can differ.
    candidates.filter(
      (event) => distanceKm(event, search)! < search.radiusKm * 0.98,
    ),
    now,
  );
}

/** Reads all pages of one search. Returns the number of events. */
async function readAll(search: Search, now: Date, changedSince?: Date) {
  let count = 0;
  let lastDay = "";
  for (let page = 1; ; page += 1) {
    const { events, removals, pages } = await jamBaseApi.getEvents({
      ...search,
      changedSince,
      page,
    });
    await storeEvents(events, now);
    await applyRemovals(removals, now);
    count += events.length;
    lastDay = events.reduce(
      (last, event) => (event.day > last ? event.day : last),
      lastDay,
    );
    if (page >= pages) {
      break;
    }
    if (page >= MAX_PAGES) {
      logger.info(`Radar: read only ${page} of ${pages} pages`);
      break;
    }
  }
  // Without a single event, a mistake of JamBase is more likely than a city
  // that lost all its concerts.
  if (!changedSince && count > 0) {
    await removeMissing(search, lastDay, now);
  }
  return count;
}

async function runSearch(
  search: Search,
  state: RadarSearch | undefined,
  now: Date,
) {
  const { key, kind } = search;
  // Stored first, so that a crash does not lead to many requests.
  await RadarSearchModel.updateOne(
    { key },
    { $set: { attemptedAt: now } },
    { upsert: true },
  );
  const needsAll =
    !state?.completedAt ||
    !state.succeededAt ||
    now.getTime() - state.completedAt.getTime() >= SCHEDULE[kind].allEveryMs;
  try {
    const events = await readAll(
      search,
      now,
      needsAll
        ? undefined
        : new Date(state!.succeededAt!.getTime() - OVERLAP_MS),
    );
    await RadarSearchModel.updateOne(
      { key },
      {
        $set: { succeededAt: now, ...(needsAll ? { completedAt: now } : {}) },
        $unset: { failingSince: 1, error: 1 },
      },
    );
    return { key, events };
  } catch (e) {
    if (e instanceof RequestLimitError) {
      throw e;
    }
    logger.warn(`Radar: could not read ${key}`, e);
    const error = String(e?.message ?? e).slice(0, MAX_ERROR_LENGTH);
    await RadarSearchModel.updateOne({ key }, { $set: { error } });
    await RadarSearchModel.updateOne(
      { key, failingSince: null },
      { $set: { failingSince: now } },
    );
    return { key, error };
  }
}

function isDue({ kind }: Search, state: RadarSearch | undefined, now: Date) {
  if (!state) {
    return true;
  }
  const waitMs =
    state.succeededAt && !state.failingSince
      ? SCHEDULE[kind].everyMs
      : RETRY_MS;
  return now.getTime() - state.attemptedAt.getTime() >= waitMs;
}

/**
 * Asks JamBase which artists the names in the line-ups are. Only for artists
 * of the users with such a name, because that needs few requests.
 */
export async function identifyPerformers(now = new Date()) {
  const keys = await RadarConcertModel.distinct("artists.key", {
    lastDay: { $gte: toDay(now) },
  });
  const artists = uniqBy(
    await RadarArtistModel.find(
      { key: { $in: keys } },
      { artistId: 1, name: 1 },
    ).lean(),
    ({ artistId }) => artistId,
  ).filter(({ artistId }) => !artistId.startsWith("local-"));
  const known = new Set(
    await RadarIdentityModel.distinct("artistId", {
      artistId: { $in: artists.map(({ artistId }) => artistId) },
      $or: [
        { jamBaseId: { $type: "string" } },
        { jamBaseCheckedAt: { $gt: new Date(now.getTime() - 30 * DAY_MS) } },
      ],
    }),
  );
  const open = artists.filter(({ artistId }) => !known.has(artistId));
  for (const part of chunk(open, IDS_PER_REQUEST)) {
    const found = await jamBaseApi.getArtistIds(
      part.map(({ artistId }) => artistId),
    );
    await RadarIdentityModel.bulkWrite(
      part.map(({ artistId, name }) => ({
        updateOne: {
          filter: { artistId },
          update: {
            $set: {
              name,
              jamBaseId: found.get(artistId) ?? null,
              jamBaseCheckedAt: now,
            },
          },
          upsert: true,
        },
      })),
    );
  }
  return open.length;
}

/** Does all searches that some user needs and that are due. */
export async function syncConcerts(now = new Date()) {
  const users = await UserModel.find({}, { _id: 1 }).lean();
  const settings = await Promise.all(
    users.map(({ _id }) => radarSettings.get(_id.toString())),
  );
  const states = new Map(
    (await RadarSearchModel.find().lean()).map((state) => [state.key, state]),
  );
  const due = uniqBy(settings.flatMap(getSearches), ({ key }) => key).filter(
    (search) => isDue(search, states.get(search.key), now),
  );
  const results: { key: string; events?: number; error?: string }[] = [];
  if (due.length === 0) {
    return results;
  }
  try {
    for (const search of due) {
      results.push(await runSearch(search, states.get(search.key), now));
    }
    await identifyPerformers(now);
  } catch (e) {
    // The concerts that are there can still be shown and announced.
    logger.warn("Radar: could not finish. The rest follows on another day", e);
  }
  return results;
}

const KEEP_PAST_DAYS = 400;

/** Past events stay for a while, because they are in the user's calendar. */
export const removeOldEvents = (now = new Date()) =>
  RadarConcertModel.deleteMany({
    lastDay: { $lt: addDays(toDay(now), -KEEP_PAST_DAYS) },
  });
