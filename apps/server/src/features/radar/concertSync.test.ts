import { beforeEach, describe, expect, test, vi } from "vitest";

import { createTestUser } from "../../../test/helpers";
import {
  act,
  concert,
  liveInBerlin,
  readConcerts,
  watch,
} from "../../../test/radar";
import {
  JamBaseUsageModel,
  RadarConcertModel,
  RadarIdentityModel,
} from "../../database/Models";
import { getConcertsPage, markEvent } from "./concerts";
import { syncConcerts } from "./concertSync";
import { FoundEvent, jamBaseApi, MAX_REQUESTS, takeRequest } from "./jambase";
import { radarSettings } from "./settings";
import { toDay } from "./time";

const NOW = new Date("2027-01-10T12:00:00Z");
const DAY_MS = 24 * 60 * 60 * 1000;
const later = (days: number) => new Date(NOW.getTime() + days * DAY_MS);

let userId: string;
beforeEach(async () => {
  ({ userId } = await createTestUser());
  await liveInBerlin(userId);
  await watch(userId, "Neon Foxes");
});

const getPage = (now = NOW) => getConcertsPage(userId, now);
const mark = async (as: "going" | "interested") => {
  const { concerts } = await getPage();
  await markEvent(userId, concerts[0]!.id, as);
  return concerts[0]!.id;
};

describe("saves requests", () => {
  const kinds = (queries: { kind: string }[]) => queries.map((q) => q.kind);

  test("asks once a day, and then only for changes", async () => {
    const events = [concert("Neon Foxes", "2027-03-12")];
    const first = await readConcerts(events);
    expect(kinds(first)).toEqual(["concerts", "festivals"]);
    expect(first[0]!.changedSince).toBeUndefined();
    const hour = 60 * 60 * 1000;
    const soon = new Date(Date.now() + hour);
    expect(await readConcerts(events, soon)).toEqual([]);
    const tomorrow = await readConcerts(events, new Date(Date.now() + DAY_MS));
    expect(kinds(tomorrow)).toEqual(["concerts"]);
    expect(tomorrow[0]!.changedSince).toBeInstanceOf(Date);
    const fortnight = new Date(Date.now() + 14 * DAY_MS);
    const [all] = await readConcerts(events, fortnight);
    expect(all!.changedSince).toBeUndefined();
  });

  test("users in one city share the requests", async () => {
    const other = await createTestUser("other");
    await liveInBerlin(other.userId);
    await radarSettings.update(other.userId, { radiusKm: 45 });
    expect(await readConcerts([])).toHaveLength(2);
  });

  test("asks nothing for a user without a place", async () => {
    await radarSettings.update(userId, { place: undefined });
    expect(await readConcerts([])).toEqual([]);
    expect(await getPage()).toMatchObject({ concerts: [], suggestions: [] });
    expect((await getPage()).place).toBeUndefined();
  });

  test("never does more requests than the free plan has", async () => {
    const day = toDay(new Date());
    await JamBaseUsageModel.create({ day, requests: MAX_REQUESTS - 1 });
    await takeRequest();
    await expect(takeRequest()).rejects.toThrow("limit");
    expect((await getPage()).source).toMatchObject({ limitReached: true });
    await takeRequest(new Date(Date.now() + 32 * DAY_MS));
  });

  test("the limit is no failure of JamBase", async () => {
    await readConcerts([concert("Neon Foxes", "2027-03-12")], NOW);
    await JamBaseUsageModel.create({
      day: toDay(new Date()),
      requests: MAX_REQUESTS,
    });
    vi.spyOn(jamBaseApi, "getEvents").mockImplementation(async () => {
      await takeRequest();
      return { events: [], removals: [], pages: 1 };
    });
    await syncConcerts(later(1));
    const { concerts, source } = await getPage(later(1));
    expect(concerts).toHaveLength(1);
    expect(source.failingSince).toBeUndefined();
  });
});

test("remembers what changed", async () => {
  const old = concert("Neon Foxes", "2027-03-12");
  await readConcerts([old], NOW);
  const id = await mark("going");
  const next = concert("Neon Foxes", "2027-04-02", {
    key: old.key,
    venue: "Große Halle",
  });
  await readConcerts([next], later(1));
  const { concerts } = await getPage(later(1));
  expect(concerts).toMatchObject([
    {
      id,
      mark: "going",
      day: "2027-04-02",
      changes: [
        { field: "date", from: "2027-03-12", to: "2027-04-02" },
        { field: "venue", from: "Kulturhalle", to: "Große Halle" },
      ],
    },
  ]);
});

test("shows that a concert moved before the first search", async () => {
  await readConcerts(
    [concert("Neon Foxes", "2027-03-12", { previousDay: "2026-11-02" })],
    NOW,
  );
  expect((await getPage()).concerts).toMatchObject([
    { changes: [{ field: "date", from: "2026-11-02" }] },
  ]);
});

test("a postponed concert keeps its mark until it has a new date", async () => {
  const old = concert("Neon Foxes", "2027-01-20", { status: "postponed" });
  await readConcerts([old], NOW);
  const id = await mark("going");
  await readConcerts([], later(20));
  await readConcerts(
    [concert("Neon Foxes", "2027-05-02", { key: old.key })],
    later(30),
  );
  expect((await getPage(later(30))).concerts).toMatchObject([
    { id, day: "2027-05-02", status: "scheduled", mark: "going" },
  ]);
});

describe("events that JamBase removes", () => {
  const event = concert("Neon Foxes", "2027-03-12");
  const other = concert("Paper Moon", "2027-06-13");

  test("disappear", async () => {
    await readConcerts([event, other], NOW);
    const removals = [{ identifier: event.key }];
    await readConcerts([], later(1), { removals });
    expect(await RadarConcertModel.distinct("key")).toEqual([other.key]);
  });

  test("disappear when only a complete search shows it", async () => {
    const elsewhere = concert("Neon Foxes", "2027-03-14", {
      latitude: 48.14,
      longitude: 11.58,
    });
    await readConcerts([event, other, elsewhere], NOW);
    await readConcerts([other], later(1));
    expect(await RadarConcertModel.countDocuments()).toBe(3);
    await readConcerts([other], later(15));
    expect((await RadarConcertModel.distinct("key")).sort()).toEqual(
      [other.key, elsewhere.key].sort(),
    );
  });

  test("stay with a note when somebody marked them", async () => {
    await readConcerts([event], NOW);
    await mark("interested");
    const removals = [{ identifier: event.key }];
    await readConcerts([], later(1), { removals });
    expect((await getPage(later(1))).concerts).toMatchObject([
      { unlisted: true, mark: "interested" },
    ]);
  });

  test.each([true, false])(
    "keep the mark when they were duplicates (new one known: %s)",
    async (isKnown) => {
      const right = concert("Neon Foxes", "2027-03-12", { key: "jambase:9" });
      await readConcerts(isKnown ? [event, right] : [event], NOW);
      const { concerts } = await getPage();
      const id = concerts.find(({ url }) => url === event.url)!.id;
      const { _id } = (await RadarConcertModel.findOne({ key: event.key }))!;
      await markEvent(userId, isKnown ? _id.toString() : id, "going");
      const removals = [{ identifier: event.key, mergedInto: right.key }];
      await readConcerts([], later(1), { removals });
      expect(await RadarConcertModel.distinct("key")).toEqual([right.key]);
      expect((await getPage(later(1))).concerts).toMatchObject([
        { mark: "going", unlisted: false },
      ]);
    },
  );
});

test("keeps the concerts while JamBase does not work", async () => {
  await readConcerts([concert("Neon Foxes", "2027-03-12")], NOW);
  const getEvents = vi
    .spyOn(jamBaseApi, "getEvents")
    .mockRejectedValue(new Error("503"));
  getEvents.mockClear();
  await syncConcerts(later(1));
  await syncConcerts(later(2));
  expect(getEvents).toHaveBeenCalledTimes(2);
  const { concerts, source } = await getPage(later(2));
  expect(concerts).toHaveLength(1);
  expect(source).toMatchObject({ checkedAt: NOW, failingSince: later(1) });
  await readConcerts([], later(3));
  expect((await getPage(later(3))).source.failingSince).toBeUndefined();
});

describe("who plays", () => {
  const spotifyId = "a".repeat(22);
  const show = (jamBaseId: string): FoundEvent =>
    concert("Moon", "2027-03-12", { artists: [{ ...act("Moon"), jamBaseId }] });

  test("is decided by the Spotify ID, not by the name", async () => {
    await watch(userId, "Moon", { artistId: spotifyId, score: 20 });
    await readConcerts([show("jambase:1")], NOW);
    // JamBase does not know the artist, and the name is short.
    expect((await getPage()).suggestions).toMatchObject([
      { reasons: [{ kind: "namesake" }] },
    ]);

    const getArtistIds = vi
      .spyOn(jamBaseApi, "getArtistIds")
      .mockResolvedValue(new Map([[spotifyId, "jambase:1"]]));
    getArtistIds.mockClear();
    await RadarIdentityModel.deleteMany({});
    await syncConcerts(later(1));
    await syncConcerts(later(2));
    expect(getArtistIds.mock.calls).toEqual([[[spotifyId]]]);
    expect((await getPage()).concerts).toMatchObject([
      { reasons: [{ kind: "watched", artistId: spotifyId }] },
    ]);

    await RadarIdentityModel.updateMany({}, { jamBaseId: "jambase:2" });
    expect(await getPage()).toMatchObject({ concerts: [], suggestions: [] });
  });
});
