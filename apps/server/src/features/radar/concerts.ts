import { Types } from "mongoose";

import {
  ArtistModel,
  RadarArtistModel,
  RadarEventModel,
  RadarIdentityModel,
  RadarMarkModel,
  RadarProfileModel,
  RadarSourceStateModel,
} from "../../database/Models";
import {
  ArtistRole,
  ConcertProvider,
  EventChange,
  EventMark,
  RadarArtist,
  RadarEvent,
  RadarIdentity,
} from "../../database/schemas/radar";
import { SpotifyImage } from "../../database/schemas/types";
import { YourSpotifyError } from "../../tools/errors/error";
import { uniqBy } from "../../tools/misc";
import { getArtistGenres } from "../genres";
import { isRelevant, sourceKey } from "./concertSync";
import { createMatcher, Match, Reason } from "./matching";
import { nameKey } from "./names";
import {
  distanceKm,
  Place,
  radarSettings,
  RadarSettings,
  SAME_CITY_KM,
} from "./settings";
import { concertSources } from "./sources";
import { toLocal } from "./time";

export interface ConcertArtist {
  name: string;
  role: ArtistRole;
  /** Only for artists that the user knows. */
  artistId?: string;
}

export interface Concert {
  id: string;
  title: string;
  /** Local date and time at the venue. */
  day: string;
  endDay?: string;
  time?: string;
  festival: boolean;
  venue?: string;
  city?: string;
  /** Only when it is not in the user's city. */
  distanceKm?: number;
  status: RadarEvent["status"];
  tickets?: RadarEvent["tickets"];
  price?: RadarEvent["price"];
  /** The sources do not show the event any more. */
  unlisted: boolean;
  changes: EventChange[];
  firstSeenAt: Date;
  /** The line-up, the user's own artists first. */
  artists: ConcertArtist[];
  /** Pictures of the artist who is the reason for the event. */
  images: SpotifyImage[];
  reasons: Reason[];
  sources: { provider: ConcertProvider; name: string; url: string }[];
  mark?: EventMark;
}

const MAX_LINE_UP = 12;
/** More would hide the good suggestions. */
const MAX_SUGGESTIONS = 40;

export const toObjectId = (userId: string) => new Types.ObjectId(userId);

export async function getUserArtists(userId: string) {
  const artists = await RadarArtistModel.find({
    owner: toObjectId(userId),
  }).lean<RadarArtist[]>();
  const identities = await RadarIdentityModel.find({
    artistId: { $in: artists.map(({ artistId }) => artistId) },
  }).lean<RadarIdentity[]>();
  return {
    artists,
    identities: new Map(
      identities.map((identity) => [identity.artistId, identity]),
    ),
  };
}

/** Pictures by artist ID. Artists without a Spotify ID can have one too. */
export async function getArtistImages(
  artistIds: string[],
  identities: Map<string, RadarIdentity>,
) {
  const artists = await ArtistModel.find(
    { id: { $in: artistIds } },
    { _id: 0, id: 1, images: 1 },
  ).lean<{ id: string; images?: SpotifyImage[] }[]>();
  const images = new Map(artists.map(({ id, images: all }) => [id, all ?? []]));
  for (const id of artistIds) {
    const image = identities.get(id)?.image;
    if (image && !images.get(id)?.length) {
      images.set(id, [{ url: image, width: 250, height: 250 }]);
    }
  }
  return images;
}

/** Undefined when the event is too far away. 0 when it is in the city. */
export function getDistance(
  event: Pick<RadarEvent, "city" | "latitude" | "longitude" | "festival">,
  {
    place,
    radiusKm,
    festivalRadiusKm,
  }: Pick<RadarSettings, "place" | "radiusKm" | "festivalRadiusKm">,
) {
  const distance = distanceKm(event, place);
  if (distance === undefined) {
    return event.city && nameKey(event.city) === nameKey(place.city)
      ? 0
      : undefined;
  }
  const limit = event.festival
    ? Math.max(radiusKm, festivalRadiusKm)
    : radiusKm;
  return distance <= limit ? distance : undefined;
}

export const getToday = (place: Place, now = new Date()) =>
  toLocal(now, place.timeZone).day;

const providerNames = new Map(
  concertSources.map(({ provider, name }) => [provider, name]),
);

async function createUserMatcher(userId: string) {
  const [{ artists, identities }, profile] = await Promise.all([
    getUserArtists(userId),
    RadarProfileModel.findOne(
      { owner: toObjectId(userId) },
      { similar: 1, genres: 1 },
    ).lean(),
  ]);
  const genres = await getArtistGenres(artists.map(({ artistId }) => artistId));
  return {
    artists,
    identities,
    match: createMatcher({ artists, identities, profile, genres }),
  };
}

export interface MatchedEvent {
  event: RadarEvent;
  match?: Match;
  mark?: EventMark;
  distanceKm: number;
}

/**
 * Events from `from` on that are near the user and fit the interests, or
 * that the user marked. Marked events stay when the place changes.
 */
export async function findEvents(
  userId: string,
  settings: RadarSettings,
  { from }: { from: string },
) {
  const owner = toObjectId(userId);
  const [events, marks, { artists, identities, match }] = await Promise.all([
    RadarEventModel.find({ lastDay: { $gte: from } })
      .sort({ day: 1, time: 1, _id: 1 })
      .lean<RadarEvent[]>(),
    RadarMarkModel.find({ owner, mark: { $ne: "seen" } }).lean(),
    createUserMatcher(userId),
  ]);
  const markByEvent = new Map(
    marks.map(({ target, mark }) => [target.toString(), mark as EventMark]),
  );
  const found = events.flatMap((event): MatchedEvent[] => {
    const mark = markByEvent.get(event._id.toString());
    const distance = getDistance(event, settings);
    const isKept = mark === "going" || mark === "interested";
    if (distance === undefined && !isKept) {
      return [];
    }
    const result = match(event);
    if (!result && !isKept) {
      return [];
    }
    return [
      {
        event,
        match: result,
        mark,
        distanceKm: distance ?? distanceKm(event, settings.place) ?? 0,
      },
    ];
  });
  return { found, artists, identities };
}

export const isOwn = ({ match, mark }: MatchedEvent) =>
  mark === "going" ||
  mark === "interested" ||
  Boolean(match?.reasons.some(({ kind }) => kind === "watched"));

async function toConcerts(
  found: MatchedEvent[],
  identities: Map<string, RadarIdentity>,
): Promise<Concert[]> {
  const images = await getArtistImages(
    found.flatMap(
      ({ match }) =>
        match?.reasons.flatMap(({ artistId }) => artistId ?? []) ?? [],
    ),
    identities,
  );
  return found.map(({ event, match, mark, distanceKm: distance }) => {
    const reasons = match?.reasons ?? [];
    // Unsure ones do not get a link: it could be another artist.
    const linked = reasons.filter(({ kind }) => kind !== "namesake");
    const artistIdOf = (name: string) =>
      linked.find(({ artist }) => nameKey(artist) === nameKey(name))?.artistId;
    // Promoters write many names in capital letters.
    const spell = (name: string) =>
      linked.find(({ artist }) => nameKey(artist) === nameKey(name))?.artist ??
      name;
    const lineUp = event.artists.map(({ name, role }) => ({
      name: spell(name),
      role,
      artistId: artistIdOf(name),
    }));
    return {
      id: event._id.toString(),
      title: spell(event.title),
      day: event.day,
      endDay: event.lastDay > event.day ? event.lastDay : undefined,
      time: event.time,
      festival: event.festival,
      venue: event.venue,
      city: event.city,
      distanceKm: distance > SAME_CITY_KM ? Math.round(distance) : undefined,
      status: event.status,
      tickets: event.tickets,
      price: event.price,
      unlisted: Boolean(event.goneAt),
      changes: event.changes,
      firstSeenAt: event.firstSeenAt,
      artists: lineUp
        .toSorted((a, b) => Number(!a.artistId) - Number(!b.artistId))
        .slice(0, MAX_LINE_UP),
      images:
        linked
          .map(({ artistId }) => (artistId && images.get(artistId)) || [])
          .find((entry) => entry.length > 0) ?? [],
      reasons,
      sources: uniqBy(
        event.listings
          .filter(({ goneAt }) => !goneAt || event.goneAt)
          .map(({ provider, url }) => ({
            provider,
            name: providerNames.get(provider) ?? provider,
            url,
          })),
        ({ provider }) => provider,
      ),
      mark,
    };
  });
}

/** Where the concerts come from, and whether each source works. */
export async function getCoverage(settings: RadarSettings) {
  const states = new Map(
    (await RadarSourceStateModel.find().lean()).map((state) => [
      state.key,
      state,
    ]),
  );
  return concertSources
    .filter((source) => isRelevant(source, settings))
    .map((source) => {
      const state = states.get(sourceKey(source, settings.place));
      return {
        id: source.id,
        name: source.name,
        homepage: source.homepage,
        covers: source.covers,
        /** Covers only one city completely. */
        local: Boolean(source.region),
        events: state?.events ?? 0,
        checkedAt: state?.succeededAt,
        failingSince: state?.failingSince,
      };
    });
}

export async function getConcertsPage(userId: string, now = new Date()) {
  const settings = await radarSettings.get(userId);
  const [{ found, identities }, sources] = await Promise.all([
    findEvents(userId, settings, { from: getToday(settings.place, now) }),
    getCoverage(settings),
  ]);
  const own = found.filter(isOwn);
  const suggested = found
    .filter((entry) => !isOwn(entry))
    .toSorted((a, b) => b.match!.score - a.match!.score)
    .slice(0, MAX_SUGGESTIONS)
    .sort((a, b) => a.event.day.localeCompare(b.event.day));
  const concerts = await toConcerts([...own, ...suggested], identities);
  return {
    place: settings.place,
    radiusKm: settings.radiusKm,
    sources,
    concerts: concerts.slice(0, own.length),
    suggestions: concerts.slice(own.length),
  };
}

/** The next concerts of the user's artists that were not hidden. */
export async function getNextConcerts(
  userId: string,
  limit: number,
  now = new Date(),
) {
  const settings = await radarSettings.get(userId);
  const { found, identities } = await findEvents(userId, settings, {
    from: getToday(settings.place, now),
  });
  return toConcerts(
    found
      .filter(
        (entry) =>
          isOwn(entry) &&
          entry.mark !== "hidden" &&
          entry.event.status !== "cancelled" &&
          !entry.event.goneAt,
      )
      .slice(0, limit),
    identities,
  );
}

/** All events of one artist near the user. */
export async function getArtistConcerts(
  userId: string,
  artistId: string,
  now = new Date(),
) {
  const settings = await radarSettings.get(userId);
  const { found, artists, identities } = await findEvents(userId, settings, {
    from: getToday(settings.place, now),
  });
  const mainId =
    artists.find(({ artistIds }) => artistIds.includes(artistId))?.artistId ??
    artistId;
  return toConcerts(
    found.filter(({ match }) =>
      match?.reasons.some(
        (reason) => reason.kind !== "namesake" && reason.artistId === mainId,
      ),
    ),
    identities,
  );
}

class UnknownEventError extends YourSpotifyError {
  type = "NOT_FOUND" as const;
  code = "UNKNOWN_EVENT";
}

export async function getEvent(id: string) {
  const event = await RadarEventModel.findById(id).lean<RadarEvent>();
  if (!event) {
    throw new UnknownEventError("This event is not known");
  }
  return event;
}

/** Marks an event, or removes the mark. */
export async function markEvent(
  userId: string,
  id: string,
  mark: EventMark | null,
) {
  const event = await getEvent(id);
  const filter = { owner: toObjectId(userId), target: event._id };
  if (!mark) {
    await RadarMarkModel.deleteOne(filter);
    return;
  }
  await RadarMarkModel.updateOne(
    filter,
    { $set: { mark }, $setOnInsert: { createdAt: new Date() } },
    { upsert: true },
  );
}
