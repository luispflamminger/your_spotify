import {
  CONCERT_PROVIDERS,
  EventChange,
  EventListing,
  RadarEvent,
} from "../../database/schemas/radar";
import {
  isSameVenue,
  isSimilarTitle,
  nameKey,
  parseLineUp,
  toEventArtists,
} from "./names";
import { distanceKm, SAME_CITY_KM } from "./settings";
import { ConcertSource, SourceEvent } from "./sources";
import { minutesBetween } from "./time";

/** An event before it is stored. */
export type EventDraft = Omit<RadarEvent, "_id"> & { _id?: RadarEvent["_id"] };

/** Doors and start of the show, or two sources that round differently. */
const MAX_TIME_DIFFERENCE_MIN = 120;

const compact = <T extends object>(value: T) =>
  Object.fromEntries(
    Object.entries(value).filter(([, entry]) => entry !== undefined),
  ) as T;

/**
 * The page of the venue knows best, then the promoter, then the others. This
 * is the order of CONCERT_PROVIDERS.
 */
const byTrust = (a: EventListing, b: EventListing) =>
  CONCERT_PROVIDERS.indexOf(a.provider) - CONCERT_PROVIDERS.indexOf(b.provider);

const isUpperCase = (text: string) =>
  text === text.toUpperCase() && text !== text.toLowerCase();

/** Works out the fields of an event from its listings. */
function describeEvent(
  listings: EventListing[],
  isKnown: (key: string) => boolean,
) {
  const shown = listings.filter((listing) => !listing.goneAt);
  const active = (shown.length > 0 ? shown : listings).toSorted(byTrust);
  const first = <K extends keyof EventListing>(key: K) =>
    active.find((listing) => listing[key] !== undefined)?.[key];
  // When sources give different dates, the one that changed last is right.
  const newest = active.reduce((a, b) => (b.changedAt > a.changedAt ? b : a));
  const sameDay = active.filter((listing) => listing.day === newest.day);
  const timed = sameDay.find((listing) => listing.time) ?? newest;
  const withPosition = active.find(({ latitude }) => latitude !== undefined);
  const titled = active.find(({ title }) => !isUpperCase(title)) ?? active[0]!;
  const tickets = active.flatMap((listing) => listing.tickets ?? []);

  const structured = active.find((listing) => listing.artists?.length);
  const fromTitles = active
    .filter((listing) => !listing.artists?.length)
    .map((listing) => parseLineUp(listing.title, isKnown))
    // The longest line-up names the most supports.
    .sort((a, b) => b.length - a.length)[0];
  const known = toEventArtists(structured?.artists ?? []);
  const artists = [
    ...known,
    ...(fromTitles ?? []).filter(
      (artist) =>
        // "A & B" next to the entries "A" and "B" adds nothing.
        !known.some(({ key }) => artist.key.includes(key)),
    ),
  ];

  return {
    title: titled.title,
    day: newest.day,
    lastDay: newest.endDay ?? newest.day,
    time: timed.time,
    timeZone: timed.timeZone ?? first("timeZone"),
    festival: active.some((listing) => listing.festival),
    venue: first("venue"),
    city: withPosition?.city ?? first("city"),
    latitude: withPosition?.latitude,
    longitude: withPosition?.longitude,
    artists,
    status:
      active.find(({ status }) => status === "cancelled")?.status ??
      newest.status,
    tickets:
      tickets.find((entry) => entry === "available") ??
      tickets.find((entry) => entry === "limited") ??
      tickets[0],
    price: first("price"),
    goneAt: shown.length > 0 ? undefined : active[0]!.goneAt,
  };
}

const MAX_CHANGES = 20;

function findChanges(before: EventDraft, after: EventDraft, at: Date) {
  const changes: EventChange[] = [];
  const add = (field: EventChange["field"], from?: string, to?: string) => {
    if (from !== to) {
      changes.push(compact({ at, field, from, to }));
    }
  };
  add("date", before.day, after.day);
  add("status", before.status, after.status);
  if (before.day === after.day && before.time && after.time) {
    add("time", before.time, after.time);
  }
  if (before.venue && after.venue && !isSameVenue(before.venue, after.venue)) {
    add("venue", before.venue, after.venue);
  }
  if ([before.tickets, after.tickets].includes("sold-out")) {
    add("tickets", before.tickets, after.tickets);
  }
  return changes;
}

/** Rebuilds an event from its listings and records what changed. */
export function rebuildEvent(
  event: EventDraft,
  isKnown: (key: string) => boolean,
  now: Date,
): EventDraft {
  const { _id, listings, changes, firstSeenAt } = event;
  const next: EventDraft = {
    ...compact(describeEvent(listings, isKnown)),
    ...(_id ? { _id } : {}),
    listings,
    changes,
    firstSeenAt,
    updatedAt: event.updatedAt,
  };
  const found = findChanges(event, next, now);
  return found.length === 0
    ? next
    : {
        ...next,
        changes: [...changes, ...found].slice(-MAX_CHANGES),
        updatedAt: now,
      };
}

function createEvent(
  listing: EventListing,
  isKnown: (key: string) => boolean,
  now: Date,
): EventDraft {
  return {
    ...compact(describeEvent([listing], isKnown)),
    listings: [listing],
    changes: [],
    firstSeenAt: now,
    updatedAt: now,
  };
}

/** Whether a listing and an event of other sources are the same concert. */
function isSameEvent(
  event: EventDraft,
  listing: EventListing,
  candidate: EventDraft,
) {
  if (event.day !== listing.day) {
    return false;
  }
  // One source gives the city and another one the district.
  const distance = distanceKm(event, listing);
  const isElsewhere =
    distance === undefined
      ? event.city &&
        listing.city &&
        nameKey(event.city) !== nameKey(listing.city)
      : distance > SAME_CITY_KM;
  if (isElsewhere) {
    return false;
  }
  const isFromSameSource = event.listings.some(
    ({ provider, goneAt }) => provider === listing.provider && !goneAt,
  );
  if (event.time && listing.time) {
    // One source lists an afternoon and an evening show as two events.
    const allowed = isFromSameSource ? 0 : MAX_TIME_DIFFERENCE_MIN;
    if (minutesBetween(event.time, listing.time) > allowed) {
      return false;
    }
  }
  const sameVenue =
    event.venue !== undefined &&
    listing.venue !== undefined &&
    isSameVenue(event.venue, listing.venue);
  if (sameVenue && isSimilarTitle(event.title, listing.title)) {
    return true;
  }
  if (isFromSameSource && !sameVenue) {
    return false;
  }
  // An artist plays one concert in the evening, so the venue may differ: one
  // source can know already that the concert moved to a larger hall. One
  // source can also have an entry for each of two headliners.
  const headliners = (draft: EventDraft) =>
    draft.artists.filter(({ role }) => role === "main").map(({ key }) => key);
  const others = new Set(headliners(candidate));
  return headliners(event).some((key) => others.has(key));
}

const listingId = ({ provider, key }: Pick<EventListing, "provider" | "key">) =>
  `${provider} ${key}`;

/**
 * Adds the answer of one source to the stored events. Returns the events
 * that are new or changed. Does not touch `events` itself.
 */
export function mergeListings(
  events: EventDraft[],
  source: Pick<ConcertSource, "provider" | "complete">,
  answer: SourceEvent[],
  {
    isKnown,
    today,
    now,
  }: { isKnown: (key: string) => boolean; today: string; now: Date },
): EventDraft[] {
  const { provider } = source;
  const drafts = events.map((event) => ({ ...event }));
  const byListing = new Map(
    drafts.flatMap((event) =>
      event.listings.map((listing) => [listingId(listing), event] as const),
    ),
  );
  const changed = new Set<EventDraft>();
  const answered = new Set(
    answer.map(({ key }) => listingId({ provider, key })),
  );
  const lastDay = answer.reduce(
    (last, { day }) => (day > last ? day : last),
    today,
  );

  // Listings that the source does not show any more. Later days can be
  // missing only because the list has a maximum length.
  const vanished = source.complete
    ? drafts.flatMap((event) =>
        event.listings
          .filter(
            (listing) =>
              listing.provider === provider &&
              !listing.goneAt &&
              listing.day >= today &&
              listing.day <= lastDay &&
              !answered.has(listingId(listing)),
          )
          .map((listing) => ({ event, listing })),
      )
    : [];

  const replaceListing = (
    event: EventDraft,
    old: EventListing,
    next: SourceEvent,
  ) => {
    const isChange =
      old.day !== next.day ||
      old.status !== next.status ||
      old.time !== next.time;
    const listing: EventListing = compact({
      ...next,
      provider,
      changedAt: isChange ? now : old.changedAt,
    });
    event.listings = event.listings.map((entry) =>
      entry === old ? listing : entry,
    );
    changed.add(event);
  };

  const newEvents: SourceEvent[] = [];
  for (const entry of answer) {
    const event = byListing.get(listingId({ provider, key: entry.key }));
    const old = event?.listings.find(
      (listing) => listing.provider === provider && listing.key === entry.key,
    );
    if (event && old) {
      replaceListing(event, old, entry);
    } else {
      newEvents.push(entry);
    }
  }

  for (const entry of newEvents) {
    // Some addresses contain the date. So one concert that vanishes while
    // another one of the same artist appears has moved to a new date.
    const isSameTitle = ({ title }: { title: string }) =>
      nameKey(title) === nameKey(entry.title);
    const moved = vanished.filter(
      ({ event, listing }) =>
        isSameTitle(listing) && event.listings.includes(listing),
    );
    if (moved.length === 1 && newEvents.filter(isSameTitle).length === 1) {
      replaceListing(moved[0]!.event, moved[0]!.listing, entry);
      continue;
    }
    const listing: EventListing = compact({
      ...entry,
      provider,
      changedAt: now,
    });
    const candidate = createEvent(listing, isKnown, now);
    const same = drafts.find((event) => isSameEvent(event, listing, candidate));
    if (same) {
      same.listings = [...same.listings, listing];
      changed.add(same);
    } else {
      drafts.push(candidate);
      changed.add(candidate);
    }
  }

  for (const { event, listing } of vanished) {
    if (event.listings.includes(listing)) {
      event.listings = event.listings.map((entry) =>
        entry === listing ? { ...listing, goneAt: now } : entry,
      );
      changed.add(event);
    }
  }

  return [...changed].map((event) => rebuildEvent(event, isKnown, now));
}
