import { beforeEach, describe, expect, test } from "vitest";

import { createTestUser } from "../../../test/helpers";
import { concert, createSource, watch } from "../../../test/radar";
import { RadarEventModel, RadarSourceStateModel } from "../../database/Models";
import { getConcertsPage, markEvent } from "./concerts";
import { readConcertSources } from "./concertSync";
import { SourceEvent } from "./sources/types";

const NOW = new Date("2027-01-10T12:00:00Z");
const later = (days: number) =>
  new Date(NOW.getTime() + days * 24 * 60 * 60 * 1000);

let userId: string;
beforeEach(async () => {
  ({ userId } = await createTestUser());
  await watch(userId, "Neon Foxes");
});

const read = (
  events: SourceEvent[],
  now = NOW,
  changes: Parameters<typeof createSource>[1] = {},
) => readConcertSources([createSource(() => events, changes)], now);

test("asks each source once a day", async () => {
  let requests = 0;
  const source = createSource(() => {
    requests += 1;
    return [concert("Neon Foxes", "2027-03-12")];
  });
  await readConcertSources([source], NOW);
  await readConcertSources([source], new Date(NOW.getTime() + 3_600_000));
  expect(requests).toBe(1);
  await readConcertSources([source], later(1));
  expect(requests).toBe(2);
});

test("does not ask a source that is far from all users", async () => {
  const region = {
    city: "Lisbon",
    latitude: 38.72,
    longitude: -9.14,
    timeZone: "Europe/Lisbon",
  };
  expect(await read([], NOW, { region })).toEqual([]);
});

describe("one concert in two sources", () => {
  const other = { id: "landstreicher", provider: "landstreicher" } as const;

  test("becomes one event", async () => {
    await read([concert("Neon Foxes", "2027-03-12")]);
    await read(
      [
        concert("NEON FOXES - Winter Tour", "2027-03-12", {
          key: "other",
          time: "19:00",
          venue: "Kulturhalle Berlin",
          price: { amount: 30, currency: "EUR" },
        }),
      ],
      NOW,
      other,
    );
    const { concerts } = await getConcertsPage(userId, NOW);
    expect(concerts).toHaveLength(1);
    expect(concerts[0]).toMatchObject({
      artists: [{ name: "Neon Foxes" }],
      price: { amount: 30 },
    });
    expect(concerts[0]!.sources).toHaveLength(2);
  });

  test("stays apart on another day or in another city", async () => {
    await read([
      concert("Neon Foxes", "2027-03-12"),
      concert("Neon Foxes", "2027-03-13"),
    ]);
    await read(
      [
        concert("Neon Foxes", "2027-03-12", {
          key: "other",
          venue: "Stadthalle",
          city: "Potsdam",
          latitude: 52.39,
          longitude: 13.06,
        }),
      ],
      NOW,
      other,
    );
    expect(await RadarEventModel.countDocuments()).toBe(3);
  });
});

test("remembers what changed", async () => {
  await read([concert("Neon Foxes", "2027-03-12")]);
  const { concerts: before } = await getConcertsPage(userId, NOW);
  await markEvent(userId, before[0]!.id, "going");
  const key = concert("Neon Foxes", "2027-03-12").key;
  await read(
    [
      concert("Neon Foxes", "2027-04-02", {
        key,
        venue: "Große Halle",
        tickets: "sold-out",
      }),
    ],
    later(1),
  );
  const { concerts } = await getConcertsPage(userId, later(1));
  expect(concerts).toMatchObject([
    {
      id: before[0]!.id,
      mark: "going",
      day: "2027-04-02",
      tickets: "sold-out",
    },
  ]);
  expect(concerts[0]!.changes.map(({ field }) => field).sort()).toEqual([
    "date",
    "tickets",
    "venue",
  ]);
});

test("marks an event that a source removed", async () => {
  await read([
    concert("Neon Foxes", "2027-03-12"),
    concert("Paper Moon", "2027-03-13"),
  ]);
  await read([concert("Paper Moon", "2027-03-13")], later(1));
  const { concerts } = await getConcertsPage(userId, later(1));
  expect(concerts).toMatchObject([{ title: "Neon Foxes", unlisted: true }]);
});

test.each([
  ["an error", () => Promise.reject(new Error("503"))],
  ["no events", () => Promise.resolve([])],
])("keeps the events when a source gives %s", async (_, fetch) => {
  await read([concert("Neon Foxes", "2027-03-12")]);
  const broken = createSource(() => [], { fetch });
  await readConcertSources([broken], later(1));
  await readConcertSources([broken], later(2));
  const { concerts, sources } = await getConcertsPage(userId, later(2));
  expect(concerts).toMatchObject([{ title: "Neon Foxes", unlisted: false }]);
  expect(sources.find(({ id }) => id === "trinity")).toMatchObject({
    events: 1,
    checkedAt: NOW,
    failingSince: later(1),
  });

  await read([concert("Neon Foxes", "2027-03-12")], later(3));
  const state = await RadarSourceStateModel.findOne({ key: /trinity/ }).lean();
  expect(state!.failingSince).toBeUndefined();
});

test("a postponed concert keeps its mark until it has a new date", async () => {
  const old = concert("Neon Foxes", "2027-01-20", { status: "postponed" });
  const other = concert("Paper Moon", "2027-06-01");
  await read([old, other]);
  const { concerts: before } = await getConcertsPage(userId, NOW);
  await markEvent(userId, before[0]!.id, "going");
  // The old date is over, and the source does not know the new one yet.
  await read([old, other], later(20));
  await read(
    [concert("Neon Foxes", "2027-05-02", { key: old.key }), other],
    later(30),
  );
  const { concerts } = await getConcertsPage(userId, later(30));
  expect(concerts).toMatchObject([
    { id: before[0]!.id, day: "2027-05-02", mark: "going" },
  ]);
  expect(concerts[0]!.changes).toMatchObject([
    { field: "date", from: "2027-01-20", to: "2027-05-02" },
    { field: "status", to: "scheduled" },
  ]);
});
