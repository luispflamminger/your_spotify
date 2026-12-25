import { z } from "zod";

import { EventStatus } from "../../../database/schemas/radar";
import { OpenDataClient } from "../../../tools/apis/openDataClient";
import { get } from "../../../tools/env";
import { readTitle } from "../names";
import { isTimeZone, toTime } from "../time";
import { parseEntries } from "./markup";
import { ConcertSource, SourceEvent, SourceFormatError } from "./types";

const client = new OpenDataClient("https://app.ticketmaster.com", {
  intervalMs: 500,
  maxAttempts: 3,
});

const PAGE_SIZE = 200;
// The API does not give more than 1000 results for one search.
const MAX_PAGES = 5;
const RADIUS_KM = 300;

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** An unknown zone is left out, because the rest of the event is still good. */
const timeZone = z
  .string()
  .optional()
  .transform((name) => (name && isTimeZone(name) ? name : undefined));

const eventSchema = z.object({
  id: z.string(),
  name: z.string().trim().min(1),
  url: z.url({ protocol: /^https?$/ }),
  dates: z.object({
    timezone: timeZone,
    start: z.object({ localDate: day, localTime: z.string().optional() }),
    end: z.object({ localDate: day.optional() }).optional(),
    status: z.object({ code: z.string() }).optional(),
  }),
  priceRanges: z
    .array(z.object({ min: z.number(), currency: z.string() }))
    .optional(),
  _embedded: z
    .object({
      venues: z
        .array(
          z.object({
            name: z.string().optional(),
            timezone: timeZone,
            city: z.object({ name: z.string() }).optional(),
            location: z
              .object({
                latitude: z.coerce.number(),
                longitude: z.coerce.number(),
              })
              .optional(),
          }),
        )
        .optional(),
      attractions: z
        .array(
          z.object({
            name: z.string().optional(),
            externalLinks: z
              .object({
                musicbrainz: z.array(z.object({ id: z.string() })).optional(),
              })
              .optional(),
          }),
        )
        .optional(),
    })
    .optional(),
});

const pageSchema = z.object({
  _embedded: z.object({ events: z.array(z.unknown()) }).optional(),
  page: z.object({ totalPages: z.number() }),
});

const STATUS: Record<string, EventStatus> = {
  cancelled: "cancelled",
  canceled: "cancelled",
  postponed: "postponed",
};

function toSourceEvent(event: z.infer<typeof eventSchema>): SourceEvent {
  const { start, end, status, timezone } = event.dates;
  const venue = event._embedded?.venues?.[0];
  const acts = (event._embedded?.attractions ?? []).filter(({ name }) => name);
  const price = event.priceRanges?.[0];
  return {
    key: event.id,
    url: event.url,
    title: readTitle(event.name).title,
    day: start.localDate,
    endDay:
      end?.localDate && end.localDate > start.localDate
        ? end.localDate
        : undefined,
    time: toTime(start.localTime),
    timeZone: timezone ?? venue?.timezone,
    festival: /\bfestival\b/i.test(event.name) || undefined,
    venue: venue?.name,
    city: venue?.city?.name,
    latitude: venue?.location?.latitude,
    longitude: venue?.location?.longitude,
    artists:
      acts.length > 0
        ? acts.map((act, i) => ({
            name: act.name!,
            role: i === 0 ? "main" : "support",
            mbid: act.externalLinks?.musicbrainz?.[0]?.id,
          }))
        : undefined,
    status: STATUS[status?.code ?? ""] ?? "scheduled",
    price: price && { amount: price.min, currency: price.currency },
  };
}

export const ticketmaster: ConcertSource = {
  id: "ticketmaster",
  provider: "ticketmaster",
  name: "Ticketmaster",
  homepage: "https://www.ticketmaster.de",
  covers: "Large concerts, with an API key of the server owner",
  perPlace: true,
  complete: false,
  mayBeEmpty: true,
  isEnabled: () => Boolean(get("TICKETMASTER_API_KEY")),
  fetch: async ({ place, today }) => {
    const events: unknown[] = [];
    for (let page = 0; page < MAX_PAGES; page += 1) {
      const answer = pageSchema.safeParse(
        await client.get("/discovery/v2/events.json", {
          params: {
            apikey: get("TICKETMASTER_API_KEY")!,
            latlong: `${place!.latitude},${place!.longitude}`,
            radius: String(RADIUS_KM),
            unit: "km",
            classificationName: "music",
            startDateTime: `${today}T00:00:00Z`,
            sort: "date,asc",
            size: String(PAGE_SIZE),
            page: String(page),
          },
        }),
      );
      if (!answer.success) {
        throw new SourceFormatError("The answer has an unknown format");
      }
      events.push(...(answer.data._embedded?.events ?? []));
      if (page + 1 >= answer.data.page.totalPages) {
        break;
      }
    }
    return parseEntries(events, eventSchema).map(toSourceEvent);
  },
};
