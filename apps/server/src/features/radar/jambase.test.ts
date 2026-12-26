import { afterEach, describe, expect, test, vi } from "vitest";

import { JamBaseUsageModel } from "../../database/Models";
import { jamBaseApi, readEventsPage } from "./jambase";

// All events here are invented. Only the format is that of JamBase.
const event = {
  "@type": "Concert",
  name: "Neon Foxes (DE) at Kulturhalle",
  identifier: "jambase:1",
  url: "https://www.jambase.com/show/neon-foxes-kulturhalle-20270312",
  eventStatus: "rescheduled",
  startDate: "2027-03-12T20:00:00",
  endDate: "2027-03-12",
  previousStartDate: "2026-11-02",
  location: {
    name: "Kulturhalle",
    address: { addressLocality: "Berlin", "x-timezone": "Europe/Berlin" },
    geo: { latitude: 52.5, longitude: 13.4 },
  },
  offers: [
    {
      category: "ticketingLinkSecondary",
      url: "https://resale.example.org/1",
      seller: { name: "Reseller" },
    },
    {
      category: "ticketingLinkPrimary",
      url: "https://tickets.example.org/1?affiliate=2",
      seller: { name: "Box Office" },
    },
  ],
  performer: [
    {
      name: "Paper Moon",
      identifier: "jambase:21",
      "x-isHeadliner": false,
      "x-performanceRank": 2,
    },
    {
      name: "Neon Foxes (DE)",
      identifier: "jambase:20",
      "x-isHeadliner": true,
      "x-performanceRank": 1,
    },
  ],
};
const answer = (...events: unknown[]) => ({
  pagination: { totalPages: 3 },
  events,
});

describe("readEventsPage", () => {
  test("reads a concert", () => {
    expect(readEventsPage(answer(event))).toEqual({
      pages: 3,
      removals: [],
      events: [
        {
          key: "jambase:1",
          url: event.url,
          title: "Neon Foxes",
          day: "2027-03-12",
          lastDay: "2027-03-12",
          time: "20:00",
          timeZone: "Europe/Berlin",
          festival: false,
          venue: "Kulturhalle",
          city: "Berlin",
          latitude: 52.5,
          longitude: 13.4,
          artists: [
            {
              jamBaseId: "jambase:20",
              name: "Neon Foxes",
              key: "neonfoxes",
              role: "main",
            },
            {
              jamBaseId: "jambase:21",
              name: "Paper Moon",
              key: "papermoon",
              role: "support",
            },
          ],
          status: "scheduled",
          tickets: {
            seller: "Box Office",
            url: "https://tickets.example.org/1?affiliate=2",
          },
          previousDay: "2026-11-02",
        },
      ],
    });
  });

  test("reads a festival without times and tickets", () => {
    const festival = {
      ...event,
      "@type": "Festival",
      name: "Lake Festival",
      eventStatus: "cancelled",
      startDate: "2027-06-04",
      endDate: "2027-06-06",
      previousStartDate: "",
      offers: [],
    };
    expect(readEventsPage(answer(festival)).events).toMatchObject([
      {
        title: "Lake Festival",
        festival: true,
        day: "2027-06-04",
        lastDay: "2027-06-06",
        time: undefined,
        status: "cancelled",
        tickets: undefined,
        previousDay: undefined,
      },
    ]);
  });

  test("reads removed events", () => {
    const removed = { identifier: "jambase:3", deletionStatus: "deleted" };
    const merged = {
      identifier: "jambase:4",
      deletionStatus: "merged",
      mergedInto: "jambase:1",
    };
    const { removals, events } = readEventsPage(answer(event, removed, merged));
    expect(events).toHaveLength(1);
    expect(removals).toMatchObject([
      { identifier: "jambase:3" },
      { identifier: "jambase:4", mergedInto: "jambase:1" },
    ]);
  });

  test("skips a broken event, but not a new format", () => {
    const broken = { ...event, location: null };
    const page = readEventsPage(answer(event, broken));
    expect(page.events).toHaveLength(1);
    expect(() => readEventsPage(answer(broken))).toThrow("unknown format");
    expect(() => readEventsPage({ success: false })).toThrow();
  });
});

describe("requests", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test("have the key, and each one counts", async () => {
    const fetch = vi.fn(async () => Response.json(answer(event)));
    vi.stubGlobal("fetch", fetch);
    await jamBaseApi.getEvents({
      kind: "festivals",
      latitude: 52.52,
      longitude: 13.41,
      radiusKm: 600,
      page: 2,
      changedSince: new Date("2027-01-10T12:00:00Z"),
    });
    const [url, options] = fetch.mock.calls[0] as unknown as [URL, RequestInit];
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      geoLatitude: "52.52",
      geoRadiusAmount: "600",
      geoRadiusUnits: "km",
      eventType: "festivals",
      dateModifiedFrom: "2027-01-10T12:00:00Z",
      page: "2",
    });
    expect(options.headers).toMatchObject({ Authorization: "Bearer test-key" });
    expect(await JamBaseUsageModel.find().lean()).toMatchObject([
      { requests: 1 },
    ]);
  });

  test("ask again without the artists that JamBase does not know", async () => {
    const [known, unknown] = ["a".repeat(22), "b".repeat(22)];
    const fetch = vi.fn(async (url: URL) =>
      url.searchParams.get("artistId")!.includes(unknown!)
        ? Response.json(
            {
              errors: [
                {
                  code: "identifier_invalid",
                  message: `No artist found for source \`spotify\` artist id \`${unknown}\``,
                },
              ],
              // Has all IDs, also the good ones.
              request: { params: { artistId: `${known}|${unknown}` } },
            },
            { status: 400 },
          )
        : Response.json({
            artists: [
              {
                identifier: "jambase:20",
                sameAs: [
                  {
                    identifier: "spotify",
                    url: `https://open.spotify.com/artist/${known}`,
                  },
                ],
              },
            ],
          }),
    );
    vi.stubGlobal("fetch", fetch);
    const ids = await jamBaseApi.getArtistIds([known!, unknown!]);
    expect([...ids]).toEqual([[known, "jambase:20"]]);
    expect(await jamBaseApi.getArtistIds([unknown!])).toEqual(new Map());
    expect(fetch).toHaveBeenCalledTimes(3);
  });
});
