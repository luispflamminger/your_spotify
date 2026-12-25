import { expect, test } from "vitest";

import { compareArtists, findComeback } from "./artists";
import { characteristic, findChapters } from "./chapters";
import { earAge } from "./earAge";
import {
  dayparts,
  findPeak,
  findRuns,
  findStandingDate,
  hoursOfDay,
  longestStreak,
} from "./habits";
import { Play, songKey } from "./history";
import { createPeriod, previousRange } from "./period";
import { artistRace } from "./race";
import { rank, tally } from "./ranking";
import {
  findLightning,
  findObsession,
  firstPlays,
  rankAlbums,
  songMilestones,
} from "./songs";
import { DAY_MS, dayKey, toDay, weekdayOf, Zone } from "./time";
import { rankTraits, TraitValues } from "./traits";
import { ROLES } from "./types";

const berlin = new Zone("Europe/Berlin");
const HOUR_MS = 3_600_000;

/** A play by local time, for example "2024-03-05 18:30". */
function play(local: string, values: Partial<Play> = {}): Play {
  const time = Date.parse(`${local.replace(" ", "T")}Z`);
  const day = Math.floor(time / DAY_MS);
  const song = values.song ?? "song";
  return {
    at: time - berlin.offset(time - HOUR_MS),
    ms: 180_000,
    exact: true,
    track: song,
    song,
    artist: "artist",
    album: "album",
    day,
    hour: Math.floor((time % DAY_MS) / HOUR_MS),
    ...values,
  };
}

const repeat = <T = Play>(count: number, create: (index: number) => T) =>
  Array.from({ length: count }, (_, index) => create(index));

const dateOf = (start: string, offset: number) =>
  dayKey(Date.parse(start) / DAY_MS + offset);

test("a zone knows both changes of the clocks", () => {
  const local = (iso: string) =>
    new Date(berlin.toLocal(Date.parse(iso))).toISOString().slice(0, 16);
  expect(local("2024-03-31T00:59:00Z")).toBe("2024-03-31T01:59");
  expect(local("2024-03-31T01:00:00Z")).toBe("2024-03-31T03:00");
  expect(local("2024-10-27T00:59:00Z")).toBe("2024-10-27T02:59");
  expect(local("2024-10-27T01:00:00Z")).toBe("2024-10-27T02:00");
  expect(new Date(berlin.startOfDay(toDay(2024, 4))).toISOString()).toBe(
    "2024-03-31T22:00:00.000Z",
  );
});

test("a year starts and ends at local midnight", () => {
  const now = Date.parse("2026-12-25T12:00:00Z");
  const year = createPeriod("2024", berlin, 0, now);
  expect(year.start.toISOString()).toBe("2023-12-31T23:00:00.000Z");
  expect(year.end.toISOString()).toBe("2024-12-31T23:00:00.000Z");
  expect(year.running).toBe(false);
  expect(year.buckets).toHaveLength(12);
  expect(weekdayOf(year.from)).toBe(0);

  const auckland = createPeriod("2024", new Zone("Pacific/Auckland"), 0, now);
  expect(auckland.start.toISOString()).toBe("2023-12-31T11:00:00.000Z");
});

test("a running period ends today and compares the same days", () => {
  const now = Date.parse("2024-02-10T12:00:00Z");
  const year = createPeriod("2024", berlin, 0, now);
  expect(year.running).toBe(true);
  expect(year.buckets.map((bucket) => bucket.key)).toEqual([
    "2024-01",
    "2024-02",
  ]);
  const before = previousRange(year)!;
  expect([dayKey(before.from), dayKey(before.to)]).toEqual([
    "2023-01-01",
    "2023-02-11",
  ]);

  const march = createPeriod("2024-03", berlin, 0, now + 60 * DAY_MS);
  const february = previousRange(march)!;
  expect([february.id, february.to - february.from]).toEqual(["2024-02", 29]);
  expect(march.buckets).toHaveLength(31);
});

test("all years start with the year of the first play", () => {
  const first = Date.parse("2016-08-13T14:00:00Z");
  const now = Date.parse("2018-01-02T00:00:00Z");
  const all = createPeriod("all", berlin, first, now);
  expect(all.buckets.map((bucket) => bucket.key)).toEqual([
    "2016",
    "2017",
    "2018",
  ]);
  expect(previousRange(all)).toBeUndefined();
});

test("versions of a song are one song, remixes are not", () => {
  const key = (name: string) => songKey(name, "a");
  expect(key("Blue - Remastered 2011")).toBe(key("Blue"));
  expect(key("Blue (feat. Someone)")).toBe(key("Blue"));
  expect(key("Blue [Deluxe Edition]")).toBe(key("BLUE"));
  expect(key("Blue - Live in Berlin")).not.toBe(key("Blue"));
  expect(key("Blue (Night Remix)")).not.toBe(key("Blue"));
  expect(key("(Remastered)")).not.toBe(key("Blue"));
  expect(songKey("Blue", "b")).not.toBe(key("Blue"));
});

test("equal amounts share a rank and keep a fixed order", () => {
  const plays = [
    ...["b", "a", "c"].flatMap((song) =>
      repeat(song === "c" ? 1 : 2, () => play("2024-01-01 10:00", { song })),
    ),
  ];
  const ranking = rank(tally(plays, (p) => p.song).values(), "number");
  expect(ranking.map(({ key, rank: place }) => [key, place])).toEqual([
    ["a", 1],
    ["b", 1],
    ["c", 3],
  ]);
  plays[0]!.ms += 1;
  expect(
    rank(tally(plays, (p) => p.song).values(), "number").map((r) => r.key),
  ).toEqual(["b", "a", "c"]);
});

test("time counts for each hour that a play touches", () => {
  const hours = hoursOfDay(
    [play("2024-01-02 00:10", { ms: 30 * 60_000 })],
    berlin,
  );
  expect(hours[23]).toBe(20 * 60_000);
  expect(hours[0]).toBe(10 * 60_000);
  expect(findPeak(hours)).toEqual({ hour: 22, share: 1 });
});

test("a streak goes over the border of the year", () => {
  const year = { from: toDay(2024, 1), to: toDay(2025, 1) };
  const days = [
    // Four days, of which two are in the year.
    ...repeat(4, (i) => play(`${dateOf("2023-12-30", i)} 10:00`)),
    ...repeat(3, (i) => play(`${dateOf("2024-05-01", i)} 10:00`)),
  ].map((p) => p.day);
  expect(longestStreak(days, year)).toMatchObject({ days: 3, total: 3 });
  expect(longestStreak(days.slice(0, 4), year)).toMatchObject({
    from: year.from,
    days: 2,
    total: 4,
  });
  expect(longestStreak([], year)).toBeUndefined();
  expect(findRuns([1, 1, 2, 5])).toEqual([
    { from: 1, to: 2 },
    { from: 5, to: 5 },
  ]);
});

test("a standing date is not just the most played artist", () => {
  const plays = [
    // Ten Sundays at 10.
    ...repeat(10, (i) =>
      play(`${dateOf("2024-01-07", i * 7)} 10:15`, { artist: "sunday" }),
    ),
    // At each hour of each day, so also on these Sundays.
    ...repeat(70, (day) => day).flatMap((day) =>
      repeat(24, (hour) =>
        play(
          `${dateOf("2024-01-07", day)} ${String(hour).padStart(2, "0")}:15`,
          { artist: "always" },
        ),
      ),
    ),
  ];
  expect(findStandingDate(plays, 8)).toMatchObject({
    artist: "sunday",
    weekday: 6,
    hour: 10,
  });
  expect(findStandingDate(plays, 11)).toBeUndefined();
});

test("the same hour on every day is not a standing date", () => {
  // On the way to work, from Monday to Friday.
  const plays = repeat(20 * 7, (index) =>
    play(`${dateOf("2024-01-01", index)} 08:10`),
  ).filter(({ day }) => weekdayOf(day) < 5);
  expect(findStandingDate(plays, 8)).toBeUndefined();
});

test("a part of the day belongs to an artist who is not played elsewhere", () => {
  const plays = repeat(20, (i) => i).flatMap((_, index) => {
    const date = dateOf("2024-01-01", index);
    return [
      play(`${date} 07:00`, { artist: "early" }),
      play(`${date} 07:30`, { artist: "always" }),
      play(`${date} 13:00`, { artist: "always" }),
      play(`${date} 20:00`, { artist: "always" }),
      play(`${date} 20:30`, { artist: "late" }),
    ];
  });
  expect(
    dayparts(plays, 10, 5).map(({ part, artist }) => [part, artist]),
  ).toEqual([
    ["morning", "early"],
    ["day", "always"],
    ["evening", "late"],
  ]);
});

test("lightning needs a new song and many plays in three days", () => {
  const plays = [
    play("2023-06-01 10:00", { song: "old" }),
    ...repeat(9, (i) => play(`2024-02-01 1${i}:00`, { song: "old" })),
    ...repeat(6, (i) => play(`2024-03-01 1${i}:00`, { song: "new" })),
    play("2024-03-09 10:00", { song: "new" }),
  ];
  const first = firstPlays(plays, (p) => p.song);
  const isNew = (p: Play) => p.day >= toDay(2024, 1);
  const found = findLightning(plays, first, isNew, 5)!;
  expect(found).toMatchObject({ song: "new", total: 7 });
  expect(found.plays).toHaveLength(6);
  expect(findLightning(plays, first, isNew, 7)).toBeUndefined();
});

test("an obsession is one song on one day", () => {
  const plays = [
    ...repeat(8, (i) => play(`${dateOf("2024-01-01", i)} 10:00`)),
    ...repeat(6, (i) => play(`2024-02-01 1${i}:00`, { song: "loop" })),
  ];
  expect(findObsession(plays, 6)?.[0]).toMatchObject({ song: "loop" });
  expect(findObsession(plays, 6, "loop")).toBeUndefined();
  expect(songMilestones(plays).map(({ count }) => count)).toEqual([1, 10]);
});

test("an album with one hit does not win", () => {
  const plays = [
    ...repeat(30, () => play("2024-01-01 10:00", { album: "hit" })),
    ...repeat(5, (i) =>
      play("2024-01-01 10:00", { album: "hit", song: `h${i}` }),
    ),
    ...repeat(20, (i) =>
      play("2024-01-01 10:00", { album: "whole", song: `w${i % 5}` }),
    ),
  ];
  const [first, second] = rankAlbums(plays, 5);
  expect(first).toMatchObject({ album: "whole", songs: 5, plays: 20 });
  expect(second).toMatchObject({ album: "hit", favourite: "song" });
});

test("the race shows who overtook whom, and when", () => {
  const months = createPeriod("2024", berlin, 0, Date.parse("2025-02-01"));
  const plays = [
    ...repeat(3, () => play("2024-01-05 10:00", { artist: "a" })),
    ...repeat(2, () => play("2024-02-05 10:00", { artist: "b" })),
    ...repeat(4, () => play("2024-04-05 10:00", { artist: "b" })),
  ];
  const { lanes, leadChanges, decision } = artistRace(
    plays,
    months.buckets,
    6,
    "number",
  );
  expect(lanes.map((lane) => lane.artist)).toEqual(["b", "a"]);
  expect(lanes[0]!.ranks.slice(0, 5)).toEqual([null, 2, 2, 1, 1]);
  expect(lanes[1]!.ranks.slice(0, 5)).toEqual([1, 1, 1, 2, 2]);
  expect(leadChanges).toBe(1);
  expect(decision).toEqual({ index: 3, from: "a" });
});

test("a comeback needs a long gap that ends in the period", () => {
  const plays = [
    ...repeat(20, () => play("2022-05-01 10:00", { artist: "back" })),
    ...repeat(20, () => play("2023-12-01 10:00", { artist: "always" })),
    ...repeat(12, () => play("2024-05-01 10:00", { artist: "back" })),
    ...repeat(30, () => play("2024-05-02 10:00", { artist: "always" })),
  ].sort((a, b) => a.at - b.at);
  const start = berlin.startOfDay(toDay(2024, 1));
  expect(findComeback(plays, start, 20, 10)).toMatchObject({
    artist: "back",
    gapDays: 731,
    playsBefore: 20,
    playsAfter: 12,
  });
  expect(findComeback(plays, start, 21, 10)).toBeUndefined();
  expect(findComeback(plays, start, 20, 13)).toBeUndefined();
});

test("two ranges are compared by the shares of their artists", () => {
  const of = (artist: string, count: number) =>
    repeat(count, () => play("2024-01-01 10:00", { artist }));
  const result = compareArtists(
    [...of("same", 5), ...of("new", 5)],
    [...of("same", 50), ...of("old", 50)],
    "number",
  );
  expect(result).toEqual({
    overlap: 1 / 3,
    stayed: ["same"],
    gone: ["old"],
    arrived: ["new"],
  });
});

const CHAPTER_OPTIONS = {
  stepDays: 7,
  minSteps: 3,
  minChapters: 2,
  maxChapters: 5,
};

test("chapters change where the artists change", () => {
  const from = toDay(2024, 1);
  const eras = [
    ["a", "b"],
    ["c", "d"],
    ["e", "f"],
  ];
  const plays = repeat(30 * 7, (index) => {
    const era = eras[Math.floor(index / 70)]!;
    return play(`${dayKey(from + index)} 10:00`, { artist: era[index % 2]! });
  });
  const found = findChapters(
    plays,
    { from, to: from + 30 * 7 },
    CHAPTER_OPTIONS,
  )!;
  expect(found.map((chapter) => chapter.from - from)).toEqual([0, 70, 140]);
  expect(found.at(-1)!.to - from).toBe(210);
  expect(
    characteristic(found[1]!.plays, plays, (p) => p.artist).slice(0, 2),
  ).toEqual(["c", "d"]);
});

test("chapters survive weeks without music and short ranges", () => {
  const from = toDay(2024, 1);
  const plays = [
    ...repeat(10, () => play("2024-01-02 10:00", { artist: "a" })),
    ...repeat(10, () => play("2024-04-02 10:00", { artist: "b" })),
  ];
  const range = { from, to: from + 100 };
  const found = findChapters(plays, range, CHAPTER_OPTIONS)!;
  expect(found.length).toBeGreaterThanOrEqual(2);
  expect(found.reduce((sum, chapter) => sum + chapter.plays.length, 0)).toBe(
    20,
  );
  expect(
    findChapters(plays, { from, to: from + 20 }, CHAPTER_OPTIONS),
  ).toBeUndefined();
});

const released = (year: number, songs: number, plays: number) =>
  Array.from({ length: songs }, (_, index) => ({
    song: `${year}-${index}`,
    releaseYear: year,
    plays,
  }));

test("the listening age follows the years that are played too often", () => {
  const nineties = [1994, 1995, 1996, 1997, 1998].flatMap((year) =>
    released(year, 4, 10),
  );
  const old = earAge([...nineties, ...released(2024, 5, 10)], 2024)!;
  expect(old.window).toMatchObject({ from: 1994, to: 1998 });
  // 18.5 years old in 1996.
  expect(old.birthYear).toBe(1977);
  expect(old.age).toBe(47);

  const young = earAge(
    [2021, 2022, 2023, 2024].flatMap((year) => released(year, 5, 10)),
    2024,
  )!;
  expect(young.age).toBeLessThan(22);
});

test("few old songs do not make a listener old", () => {
  const songs = [...released(1965, 2, 15), ...released(2023, 10, 10)];
  expect(earAge(songs, 2024)!.age).toBeLessThan(25);
  expect(earAge([], 2024)).toBeUndefined();
  expect(earAge(released(2000, 1, 3), 2024)).toBeUndefined();
});

test("the role is the most unusual trait, compared with other years", () => {
  const values = (changes: Partial<TraitValues>): TraitValues => ({
    ...(Object.fromEntries(
      ROLES.map((role) => [role, undefined]),
    ) as TraitValues),
    "night-porter": 0.3,
    weekender: 0.3,
    ...changes,
  });
  const alone = rankTraits(values({}), []);
  expect(alone.ownReference).toBe(false);
  expect(alone.traits.map(({ role }) => role)).toEqual([
    "night-porter",
    "weekender",
  ]);

  // Always up at night, but this year the weekends were special.
  const others = repeat(3, () => values({}));
  const compared = rankTraits(values({ weekender: 0.6 }), others);
  expect(compared.ownReference).toBe(true);
  expect(compared.traits[0]).toMatchObject({ role: "weekender", usual: 0.3 });
});
