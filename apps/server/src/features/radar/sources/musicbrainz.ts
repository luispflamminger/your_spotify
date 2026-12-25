import { z } from "zod";

import { RadarVenueModel } from "../../../database/Models";
import { searchMusicBrainz } from "../../../tools/apis/musicBrainzApi";
import { chunk, uniq } from "../../../tools/misc";
import { nameKey } from "../names";
import { addDays, toTime } from "../time";
import { parseEntries } from "./markup";
import { ConcertSource, SourceEvent } from "./types";

/** The search answers with at most 100 entries, and a URL has a limit. */
const MAX_IDS_PER_REQUEST = 100;
const MAX_ARTISTS = 200;
const LOOK_AHEAD_DAYS = 730;
const MAX_NAMES_IN_TITLE = 3;

const named = z.object({ id: z.string(), name: z.string() });

const eventSchema = z.object({
  id: z.string(),
  name: z.string().trim().min(1),
  type: z.string().nullish(),
  cancelled: z.boolean().nullish(),
  time: z.string().nullish(),
  "life-span": z.object({ begin: z.string(), end: z.string().nullish() }),
  relations: z
    .array(
      z.object({
        type: z.string(),
        artist: named.nullish(),
        place: named.nullish(),
        area: named.nullish(),
      }),
    )
    .default([]),
});
type MusicBrainzEvent = z.infer<typeof eventSchema>;

const placeSchema = z.object({
  id: z.string(),
  coordinates: z
    .object({ latitude: z.coerce.number(), longitude: z.coerce.number() })
    .nullish(),
  area: z.object({ name: z.string() }).nullish(),
});

const areaSchema = named.extend({
  aliases: z
    .array(z.object({ name: z.string() }))
    .nullish()
    .transform((aliases) => aliases ?? []),
});

/** The name of a concert is often that of the tour, without the artist. */
function getTitle({ name, type, relations }: MusicBrainzEvent) {
  const performers = relations.flatMap((relation) =>
    relation.type === "main performer" && relation.artist
      ? [relation.artist.name]
      : [],
  );
  return type === "Festival" ||
    performers.length === 0 ||
    performers.length > MAX_NAMES_IN_TITLE
    ? name
    : performers.join(" + ");
}

const FULL_DAY = /^\d{4}-\d{2}-\d{2}$/;
const placeOf = (event: MusicBrainzEvent) =>
  event.relations.find(({ type }) => type === "held at")?.place;

/** The position of the venues. Known ones come from the database. */
async function getVenues(ids: string[]) {
  const known = await RadarVenueModel.find({ mbid: { $in: ids } }).lean();
  const venues = new Map(known.map((venue) => [venue.mbid, venue]));
  const missing = ids.filter((id) => !venues.has(id));
  for (const part of chunk(missing, MAX_IDS_PER_REQUEST)) {
    const places = parseEntries(
      await searchMusicBrainz("place", `pid:(${part.join(" OR ")})`),
      placeSchema,
    );
    for (const { id, coordinates, area } of places) {
      const venue = { mbid: id, ...coordinates, city: area?.name };
      await RadarVenueModel.updateOne(
        { mbid: id },
        { $set: venue },
        { upsert: true },
      );
      venues.set(id, venue as (typeof known)[number]);
    }
  }
  return venues;
}

async function toSourceEvents(entries: unknown[]): Promise<SourceEvent[]> {
  const events = parseEntries(entries, eventSchema).filter((event) =>
    // Some events have only a month or a year.
    FULL_DAY.test(event["life-span"].begin),
  );
  const venues = await getVenues(
    uniq(events.flatMap((event) => placeOf(event)?.id ?? [])),
  );
  return events.map((event) => {
    const { begin, end } = event["life-span"];
    const place = placeOf(event);
    const venue = place && venues.get(place.id);
    return {
      key: event.id,
      url: `https://musicbrainz.org/event/${event.id}`,
      title: getTitle(event),
      day: begin,
      endDay: end && FULL_DAY.test(end) && end > begin ? end : undefined,
      time: toTime(event.time),
      festival: event.type === "Festival",
      venue: place?.name,
      // The area of a venue can be a district only.
      city:
        event.relations.find(({ type }) => type === "held in")?.area?.name ??
        venue?.city,
      latitude: venue?.latitude,
      longitude: venue?.longitude,
      artists: event.relations.flatMap(({ type, artist }) =>
        artist && /performer|support|guest/.test(type)
          ? [
              {
                name: artist.name,
                mbid: artist.id,
                role: /support|guest/.test(type) ? "support" : "main",
              } as const,
            ]
          : [],
      ),
      status: event.cancelled ? "cancelled" : "scheduled",
    };
  });
}

const dateRange = (today: string) =>
  `begin:[${today} TO ${addDays(today, LOOK_AHEAD_DAYS)}]`;
const quote = (text: string) => `"${text.replace(/[\\"]/g, " ")}"`;

const shared = {
  provider: "musicbrainz",
  name: "MusicBrainz",
  homepage: "https://musicbrainz.org",
  complete: false,
  mayBeEmpty: true,
} as const;

/** Everything in the city of the user. */
export const musicbrainzCity: ConcertSource = {
  ...shared,
  id: "musicbrainz-city",
  covers: "Concerts that volunteers entered, few but in all cities",
  perPlace: true,
  fetch: async ({ place, today }) => {
    const city = quote(place!.city);
    const areas = parseEntries(
      await searchMusicBrainz("area", `area:${city} OR alias:${city}`),
      areaSchema,
    );
    // Best match first. Others have the name in a longer one.
    const area = areas.find(({ name, aliases }) =>
      [name, ...aliases.map((alias) => alias.name)].some(
        (other) => nameKey(other) === nameKey(place!.city),
      ),
    );
    return area
      ? toSourceEvents(
          await searchMusicBrainz(
            "event",
            `aid:${area.id} AND ${dateRange(today)}`,
          ),
        )
      : [];
  },
};

/** Events of the watched artists anywhere. Finds festivals. */
export const musicbrainzArtists: ConcertSource = {
  ...shared,
  id: "musicbrainz-artists",
  covers: "Festivals and concerts of your artists that volunteers entered",
  fetch: async ({ mbids, today }) => {
    const entries: unknown[] = [];
    for (const part of chunk(
      mbids.slice(0, MAX_ARTISTS),
      MAX_IDS_PER_REQUEST,
    )) {
      entries.push(
        ...(await searchMusicBrainz(
          "event",
          `arid:(${part.join(" OR ")}) AND ${dateRange(today)}`,
        )),
      );
    }
    const events = await toSourceEvents(entries);
    return [...new Map(events.map((event) => [event.key, event])).values()];
  },
};
