import { z } from "zod";

import { JamBaseUsageModel } from "../../database/Models";
import { EventDetails, EventStatus } from "../../database/schemas/radar";
import { OpenDataClient, OpenDataError } from "../../tools/apis/openDataClient";
import { get } from "../../tools/env";
import { logger } from "../../tools/logger";
import { uniqBy } from "../../tools/misc";
import { nameKey } from "./names";
import { addDays, isTimeZone, toDay } from "./time";

/**
 * Concerts come from JamBase, https://data.jambase.com. The free plan has
 * 1,000 requests a month and shows the next 6 months. More requests are not
 * blocked but cost money, so the app itself has to stop.
 */
const PERIOD_DAYS = 31;
export const MAX_REQUESTS = 900;

export const isJamBaseEnabled = () => Boolean(get("JAMBASE_API_KEY"));

export class RequestLimitError extends Error {}

/** Counts by day, because the month of JamBase starts on any day. */
export async function getRequestsLeft(now = new Date()) {
  const days = await JamBaseUsageModel.find({
    day: { $gt: addDays(toDay(now), -PERIOD_DAYS) },
  }).lean();
  return MAX_REQUESTS - days.reduce((sum, { requests }) => sum + requests, 0);
}

export async function takeRequest(now = new Date()) {
  if ((await getRequestsLeft(now)) <= 0) {
    throw new RequestLimitError(
      `The limit of ${MAX_REQUESTS} requests in ${PERIOD_DAYS} days is reached`,
    );
  }
  await JamBaseUsageModel.updateOne(
    { day: toDay(now) },
    { $inc: { requests: 1 } },
    { upsert: true },
  );
}

const client = new OpenDataClient("https://api.data.jambase.com/v3", {
  // The rate limit is 60 requests a minute.
  intervalMs: 1_100,
  maxAttempts: 2,
  headers: () => ({ Authorization: `Bearer ${get("JAMBASE_API_KEY")}` }),
  beforeAttempt: () => takeRequest(),
});

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}/);

const eventSchema = z.object({
  "@type": z.enum(["Concert", "Festival"]),
  identifier: z.string(),
  name: z.string().trim().min(1),
  url: z.url({ protocol: /^https$/ }),
  eventStatus: z.string(),
  startDate: day,
  endDate: z.string().optional(),
  /** Empty when the date did not change. */
  previousStartDate: z.string().optional(),
  location: z.object({
    name: z.string().optional(),
    address: z
      .object({
        addressLocality: z.string().optional(),
        "x-timezone": z.string().optional(),
      })
      .optional(),
    geo: z.object({ latitude: z.number(), longitude: z.number() }),
  }),
  offers: z
    .array(
      z.object({
        category: z.string(),
        url: z.string(),
        seller: z.object({ name: z.string() }),
      }),
    )
    .default([]),
  performer: z
    .array(
      z.object({
        name: z.string(),
        identifier: z.string(),
        "x-isHeadliner": z.boolean().optional(),
        "x-performanceRank": z.number().nullish(),
      }),
    )
    .default([]),
});

/** An event that is not in the database of JamBase any more. */
const removalSchema = z.object({
  identifier: z.string(),
  deletionStatus: z.string(),
  /** The event that replaces a duplicate. */
  mergedInto: z.string().optional(),
});
export type Removal = Pick<
  z.infer<typeof removalSchema>,
  "identifier" | "mergedInto"
>;

export type FoundEvent = EventDetails & { previousDay?: string };

const STATUS: Record<string, EventStatus> = {
  cancelled: "cancelled",
  postponed: "postponed",
};

/** "Moon (DE)" is how JamBase tells apart artists with the same name. */
const withoutCountry = (name: string) =>
  name.replace(/\s+\([A-Z]{2,3}\)$/, "").trim();

const isWebAddress = (url: string) => /^https?:\/\//.test(url);

function toEvent(event: z.infer<typeof eventSchema>): FoundEvent {
  const { location, startDate, previousStartDate, performer } = event;
  const festival = event["@type"] === "Festival";
  const startDay = startDate.slice(0, 10);
  const endDay = event.endDate?.slice(0, 10) ?? "";
  const { addressLocality, "x-timezone": timeZone } = location.address ?? {};
  const seller = event.offers.find(
    ({ category, url }) =>
      category === "ticketingLinkPrimary" && isWebAddress(url),
  );
  const place = ` at ${location.name}`;
  const ranked = performer.toSorted(
    (a, b) =>
      (a["x-performanceRank"] ?? Infinity) -
        (b["x-performanceRank"] ?? Infinity) || 0, // Infinity - Infinity
  );
  return {
    key: event.identifier,
    url: event.url,
    // The name of a concert is "Artist at Venue".
    title: withoutCountry(
      event.name.endsWith(place)
        ? event.name.slice(0, -place.length)
        : event.name,
    ),
    day: startDay,
    lastDay: endDay > startDay ? endDay : startDay,
    // A date without a time has no known start.
    time: startDate.match(/T(\d{2}:\d{2})/)?.[1],
    timeZone: timeZone && isTimeZone(timeZone) ? timeZone : undefined,
    festival,
    venue: location.name || undefined,
    city: addressLocality || undefined,
    latitude: location.geo.latitude,
    longitude: location.geo.longitude,
    artists: uniqBy(
      ranked.map((artist) => ({
        jamBaseId: artist.identifier,
        name: withoutCountry(artist.name),
        key: nameKey(withoutCountry(artist.name)),
        role: artist["x-isHeadliner"]
          ? ("main" as const)
          : ("support" as const),
      })),
      ({ jamBaseId }) => jamBaseId,
    ),
    status: STATUS[event.eventStatus] ?? "scheduled",
    // As it is: JamBase does not allow changes of these links.
    tickets: seller && { seller: seller.seller.name, url: seller.url },
    previousDay: day.safeParse(previousStartDate).success
      ? previousStartDate!.slice(0, 10)
      : undefined,
  };
}

const pageSchema = z.object({
  pagination: z.object({ totalPages: z.number() }),
  events: z.array(z.unknown()),
});

export interface EventsPage {
  events: FoundEvent[];
  removals: Removal[];
  pages: number;
}

export function readEventsPage(answer: unknown): EventsPage {
  const { pagination, events } = pageSchema.parse(answer);
  const page: EventsPage = {
    events: [],
    removals: [],
    pages: pagination.totalPages,
  };
  const problems: string[] = [];
  for (const entry of events) {
    const removal = removalSchema.safeParse(entry);
    if (removal.success) {
      page.removals.push(removal.data);
      continue;
    }
    const event = eventSchema.safeParse(entry);
    if (event.success) {
      page.events.push(toEvent(event.data));
    } else {
      problems.push(z.prettifyError(event.error));
    }
  }
  // Single broken entries are normal. When most are, the format has changed.
  if (problems.length > events.length / 2) {
    throw new Error(`JamBase events have an unknown format: ${problems[0]}`);
  }
  if (problems.length > 0) {
    logger.debug(`Radar: skipped ${problems.length} events: ${problems[0]}`);
  }
  return page;
}

export interface EventQuery {
  kind: "concerts" | "festivals";
  latitude: number;
  longitude: number;
  radiusKm: number;
  /** Only events that changed since then. */
  changedSince?: Date;
  /** The first one is 1. */
  page: number;
}

const PAGE_SIZE = 100;

async function getEvents(query: EventQuery) {
  const { kind, changedSince } = query;
  return readEventsPage(
    await client.get("/events", {
      params: {
        geoLatitude: String(query.latitude),
        geoLongitude: String(query.longitude),
        geoRadiusAmount: String(query.radiusKm),
        geoRadiusUnits: "km",
        perPage: String(PAGE_SIZE),
        page: String(query.page),
        ...(kind === "festivals" ? { eventType: "festivals" } : {}),
        ...(changedSince
          ? { dateModifiedFrom: `${changedSince.toISOString().slice(0, 19)}Z` }
          : {}),
      },
    }),
  );
}

/** More do not fit into one request. */
export const IDS_PER_REQUEST = 100;

const artistsSchema = z.object({
  artists: z.array(
    z.object({
      identifier: z.string(),
      sameAs: z
        .array(z.object({ identifier: z.string(), url: z.string() }))
        .default([]),
    }),
  ),
});

const SPOTIFY_ID = /[0-9A-Za-z]{22}/;

const errorsSchema = z.object({
  errors: z.array(z.object({ message: z.string() })),
});

/** One unknown ID makes the whole request fail. The answer names them all. */
function getUnknownIds(e: unknown) {
  if (!(e instanceof OpenDataError) || e.status !== 400) {
    return new Set<string>();
  }
  const { errors } = errorsSchema.parse(JSON.parse(e.body ?? ""));
  return new Set(
    errors.flatMap(({ message }) => message.match(SPOTIFY_ID)?.[0] ?? []),
  );
}

/** The IDs at JamBase by Spotify ID. Unknown artists are not in the map. */
async function getArtistIds(spotifyIds: string[]) {
  const ask = async (ids: string[]) => {
    const found = new Map<string, string>();
    if (ids.length === 0) {
      return found;
    }
    const { artists } = artistsSchema.parse(
      await client.get("/artists", {
        params: {
          artistId: ids.map((id) => `spotify:${id}`).join("|"),
          perPage: String(IDS_PER_REQUEST),
        },
      }),
    );
    for (const { identifier, sameAs } of artists) {
      const link = sameAs.find((entry) => entry.identifier === "spotify");
      const id = link?.url.match(SPOTIFY_ID)?.[0];
      if (id) {
        found.set(id, identifier);
      }
    }
    return found;
  };
  try {
    return await ask(spotifyIds);
  } catch (e) {
    const unknown = getUnknownIds(e);
    if (!spotifyIds.some((id) => unknown.has(id))) {
      throw e;
    }
    return ask(spotifyIds.filter((id) => !unknown.has(id)));
  }
}

/** The requests to JamBase. Tests replace them. */
export const jamBaseApi = { getEvents, getArtistIds };
