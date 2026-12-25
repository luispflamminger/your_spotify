import { beforeEach, describe, expect, test, vi } from "vitest";

import { searchMusicBrainz } from "../../../tools/apis/musicBrainzApi";
import { getWebPage } from "../../../tools/apis/webPage";
import { BERLIN } from "../settings";
import { landstreicher } from "./landstreicher";
import { musicbrainzArtists, musicbrainzCity } from "./musicbrainz";
import { privatclub } from "./privatclub";
import { ticketmaster } from "./ticketmaster";
import { trinity } from "./trinity";
import { SourceFormatError } from "./types";

vi.mock("../../../tools/apis/webPage", () => ({ getWebPage: vi.fn() }));
vi.mock("../../../tools/apis/musicBrainzApi", () => ({
  searchMusicBrainz: vi.fn(),
}));

const page = vi.mocked(getWebPage);
const search = vi.mocked(searchMusicBrainz);
beforeEach(() => {
  page.mockReset();
  search.mockReset();
});

const request = { mbids: ["mbid-foxes"], today: "2027-01-01" };

// All events here are invented. Only the format is that of the real sources.
const feedItem = (title: string, date: string, description: string) => `<item>
  <title><![CDATA[${title}]]></title>
  <link>https://trinitymusic.de/events/${encodeURIComponent(title)}</link>
  <pubDate>${date}</pubDate>
  <description><![CDATA[${description}]]></description>
</item>`;

describe("Trinity", () => {
  test("reads the feed", async () => {
    page.mockResolvedValue(`<?xml version="1.0"?><rss version="2.0"><channel>
      <title>Events</title>
      ${feedItem("Neon Foxes", "Fri, 12 Mar 2027 19:00:00 +0000", "Freitag, 12. März 2027 - 20:00 - 23:00<br>Kulturhalle<br>Musterstr. 1<br>Berlin")}
      ${feedItem("Rock &amp; Moos - AUSVERKAUFT", "Sat, 12 Jun 2027 22:00:00 +0000", "Sonntag, 13. Juni 2027<br />Garten<br />Berlin")}
    </channel></rss>`);
    const [first, second] = await trinity.fetch(request);
    expect(first).toMatchObject({
      title: "Neon Foxes",
      day: "2027-03-12",
      time: "20:00",
      venue: "Kulturhalle",
      city: "Berlin",
      status: "scheduled",
    });
    // Midnight in Berlin, and the text has no time.
    expect(second).toMatchObject({ day: "2027-06-13", tickets: "sold-out" });
    expect(second!.time).toBeUndefined();
  });

  test("complains about another format", async () => {
    page.mockResolvedValue("<html>We have a new page</html>");
    await expect(trinity.fetch(request)).rejects.toThrow(SourceFormatError);
    page.mockResolvedValue("<rss><item><name>Neon Foxes</name></item></rss>");
    await expect(trinity.fetch(request)).rejects.toThrow(SourceFormatError);
  });
});

const jsonLd = (...events: object[]) =>
  `<html><script type="application/ld+json">{ broken</script>
   <script type="application/ld+json">${JSON.stringify({ "@graph": events })}</script></html>`;
const event = (changes: object) => ({
  "@type": "MusicEvent",
  name: "Neon Foxes",
  url: "https://example.org/neon-foxes",
  startDate: "2027-03-12T20:00:00+01:00",
  eventStatus: "https://schema.org/EventScheduled",
  location: {
    "@type": "Place",
    name: "Kulturhalle",
    address: { addressLocality: "Berlin" },
  },
  offers: [
    {
      availability: "https://schema.org/InStock",
      price: "32.50",
      priceCurrency: "EUR",
    },
  ],
  ...changes,
});

describe("sources with schema.org events", () => {
  test("Landstreicher", async () => {
    page.mockResolvedValue(
      jsonLd(
        event({ name: "Neon Foxes Berlin 2027 - Tickets" }),
        event({
          name: "Paper Moon",
          url: "https://example.org/paper-moon",
          eventStatus: "https://schema.org/EventCancelled",
          offers: { availability: "https://schema.org/SoldOut" },
        }),
      ),
    );
    expect(await landstreicher.fetch(request)).toMatchObject([
      {
        title: "Neon Foxes",
        day: "2027-03-12",
        time: "20:00",
        venue: "Kulturhalle",
        tickets: "available",
        price: { amount: 32.5, currency: "EUR" },
      },
      { title: "Paper Moon", status: "cancelled", tickets: "sold-out" },
    ]);
  });

  test("Privatclub leaves out club nights", async () => {
    page.mockResolvedValue(
      jsonLd(
        event({ description: "Konzert am Freitag" }),
        event({ name: "Disco", description: "Party am Samstag" }),
      ),
    );
    const events = await privatclub.fetch(request);
    expect(events.map(({ title }) => title)).toEqual(["Neon Foxes"]);
  });

  test("one odd entry does no harm, many do", async () => {
    const good = Array.from({ length: 9 }, (_, i) =>
      event({ url: `https://example.org/${i}` }),
    );
    page.mockResolvedValue(jsonLd(...good, event({ startDate: "soon" })));
    expect(await landstreicher.fetch(request)).toHaveLength(9);
    page.mockResolvedValue(jsonLd(event({}), event({ startDate: "soon" })));
    await expect(landstreicher.fetch(request)).rejects.toThrow(
      SourceFormatError,
    );
  });
});

describe("MusicBrainz", () => {
  const festival = {
    id: "event-1",
    name: "Moos Open Air 2027",
    type: "Festival",
    "life-span": { begin: "2027-07-02", end: "2027-07-04" },
    relations: [
      { type: "held at", place: { id: "place-1", name: "Waldpark" } },
      {
        type: "main performer",
        artist: { id: "mbid-foxes", name: "Neon Foxes" },
      },
      { type: "support act", artist: { id: "mbid-moon", name: "Paper Moon" } },
    ],
  };
  const concert = {
    id: "event-2",
    name: "The Long Winter Tour",
    type: "Concert",
    time: "19:30",
    cancelled: true,
    "life-span": { begin: "2027-02-01", end: "2027-02-01" },
    relations: [
      festival.relations[1],
      { type: "held at", place: { id: "place-1", name: "Waldpark" } },
      { type: "held in", area: { id: "area-1", name: "Berlin" } },
    ],
  };
  const answers: Record<string, unknown[]> = {
    area: [{ id: "area-1", name: "Berlin", aliases: [] }],
    event: [
      festival,
      concert,
      { ...concert, id: "event-3", "life-span": { begin: "2027" } },
    ],
    place: [
      {
        id: "place-1",
        coordinates: { latitude: "52.5", longitude: "13.4" },
        area: { name: "Mitte" },
      },
    ],
  };
  beforeEach(() => {
    search.mockImplementation(async (entity) => answers[entity]!);
  });

  test("reads the events of a city", async () => {
    const events = await musicbrainzCity.fetch({ ...request, place: BERLIN });
    expect(events).toMatchObject([
      {
        key: "event-1",
        title: "Moos Open Air 2027",
        festival: true,
        day: "2027-07-02",
        endDay: "2027-07-04",
        latitude: 52.5,
        artists: [
          { name: "Neon Foxes", mbid: "mbid-foxes", role: "main" },
          { name: "Paper Moon", role: "support" },
        ],
      },
      // The artist and not the tour, the city and not the district.
      {
        title: "Neon Foxes",
        city: "Berlin",
        time: "19:30",
        status: "cancelled",
      },
    ]);
  });

  test("asks for each venue only once", async () => {
    await musicbrainzArtists.fetch(request);
    await musicbrainzArtists.fetch(request);
    const entities = search.mock.calls.map(([entity]) => entity);
    expect(entities).toEqual(["event", "place", "event"]);
    expect(search.mock.calls[0]![1]).toContain("arid:(mbid-foxes)");
  });
});

test("Ticketmaster leaves out an unknown time zone", async () => {
  const entry = (id: string, timezone: string, venueZone?: string) => ({
    id,
    name: "Neon Foxes",
    url: `https://example.org/${id}`,
    dates: { timezone, start: { localDate: "2027-03-12", localTime: "20:00" } },
    _embedded: { venues: [{ name: "Kulturhalle", timezone: venueZone }] },
  });
  vi.stubGlobal(
    "fetch",
    vi.fn(async () =>
      Response.json({
        page: { totalPages: 1 },
        _embedded: {
          events: [
            entry("1", "Europe/Berlin"),
            entry("2", "Mars/Base"),
            entry("3", "Mars/Base", "Europe/Vienna"),
          ],
        },
      }),
    ),
  );
  const events = await ticketmaster.fetch({ ...request, place: BERLIN });
  vi.unstubAllGlobals();
  expect(events.map(({ timeZone }) => timeZone)).toEqual([
    "Europe/Berlin",
    undefined,
    "Europe/Vienna",
  ]);
});
