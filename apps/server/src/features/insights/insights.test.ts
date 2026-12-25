import { describe, expect, test } from "vitest";

import { createTestUser } from "../../../test/helpers";
import {
  AlbumModel,
  ArtistModel,
  InfosModel,
  InsightReportModel,
  TrackModel,
} from "../../database/Models";
import { User } from "../../database/schemas/user";
import { deleteUser } from "../../tools/user";
import { getDay, getOnThisDay } from "./days";
import {
  discoveryReport,
  findComebacks,
  newArtistsPerMonth,
} from "./discovery";
import { findEras } from "./eras";
import { buildHistory, songKey, StoredPlay } from "./history";
import { lifeReport } from "./life";
import { findTrips, placesReport } from "./places";
import { recordsReport } from "./records";
import { getReport, refreshAll } from "./reports";
import { findStreaks, rhythmReport } from "./rhythm";
import { findSessions } from "./sessions";
import { Tally, typicalOf } from "./tally";
import { dayKey, dayOf, monthKey, weekdayOf, Zone } from "./time";

const berlin = new Zone("Europe/Berlin");
const HOUR = 3_600_000;
const MINUTE = 60_000;

/** A play of three minutes that ends at `at`. The track belongs to its artist. */
const play = (
  at: string,
  track: string,
  artist = "a",
  other: Partial<StoredPlay> = {},
): StoredPlay => ({
  id: track,
  primaryArtistId: artist,
  durationMs: 3 * MINUTE,
  played_at: new Date(at),
  ...other,
});

const historyOf = (
  plays: StoredPlay[],
  { now = "2024-06-01T12:00:00Z", skips = [] as string[] } = {},
) =>
  buildHistory(
    {
      plays,
      skips,
      tracks: [...new Set(plays.map((p) => p.id))].map((id) => ({
        id,
        name: `Song ${id}`,
        album: `album-${id}`,
        artist: plays.find((p) => p.id === id)!.primaryArtistId,
      })),
      albums: [],
    },
    berlin,
    Date.parse(now),
  );

const onDay = (day: number, time = "12:00:00") => `${dayKey(day)}T${time}Z`;

describe("time", () => {
  test("uses the offset of the moment, also on days with a clock change", () => {
    // The clock went from 2:00 to 3:00 at 1:00 UTC.
    const local = (at: string) =>
      new Date(berlin.toLocal(Date.parse(at))).toISOString().slice(11, 16);
    expect(local("2024-03-31T00:59:00Z")).toBe("01:59");
    expect(local("2024-03-31T01:00:00Z")).toBe("03:00");
    const day = dayOf(2024, 3, 31);
    expect(berlin.startOfDay(day + 1) - berlin.startOfDay(day)).toBe(23 * HOUR);
  });

  test("counts days and months", () => {
    expect(weekdayOf(dayOf(2024, 1, 1))).toBe(0);
    expect(weekdayOf(dayOf(1969, 12, 28))).toBe(6);
    expect(monthKey(2024 * 12 + 11)).toBe("2024-12");
  });
});

describe("history", () => {
  test("joins editions of a song, but not other recordings", () => {
    const key = songKey("Sun", "a");
    expect(songKey("Sun (feat. Moon)", "a")).toBe(key);
    expect(songKey("Sun - 2011 Remaster", "a")).toBe(key);
    expect(songKey("Sun - Live", "a")).not.toBe(key);
    expect(songKey("Sun", "b")).not.toBe(key);
  });

  test("uses the most played track and the oldest release of a song", () => {
    const { songs } = buildHistory(
      {
        plays: [
          play("2024-01-01T10:00:00Z", "single"),
          play("2024-01-02T10:00:00Z", "album"),
          play("2024-01-03T10:00:00Z", "album"),
        ],
        skips: ["single"],
        tracks: [
          { id: "single", name: "Sun", album: "s", artist: "a" },
          { id: "album", name: "Sun (Album Version)", album: "l", artist: "a" },
        ],
        albums: [
          { id: "s", release_date: "2019" },
          { id: "l", release_date: "2020-05-01" },
        ],
      },
      berlin,
      Date.now(),
    );
    expect(songs).toEqual([
      { id: "album", artist: "a", plays: 3, skips: 1, releaseYear: 2019 },
    ]);
  });

  test("starts after a few early plays and a long break", () => {
    const first = dayOf(2020, 1, 1);
    const plays = [
      play("2015-01-01T12:00:00Z", "x"),
      ...Array.from({ length: 200 }, (_, i) => play(onDay(first + i), "x")),
    ];
    expect(historyOf(plays).start).toBe(first);
  });
});

describe("tally", () => {
  test("ranks what is typical above what is always there", () => {
    const all = new Tally<string>();
    all.add("evergreen", 1000);
    all.add("summer hit", 60);
    all.add("one play", 1);
    const part = new Tally<string>();
    part.add("evergreen", 100);
    part.add("summer hit", 60);
    part.add("one play", 1);
    expect(typicalOf(part, all).map(({ key }) => key)).toEqual([
      "summer hit",
      "one play",
      "evergreen",
    ]);
  });
});

describe("eras", () => {
  const month = (entries: Record<string, number>) => {
    const tally = new Tally<string>();
    for (const [id, hours] of Object.entries(entries)) {
      tally.add(id, hours);
    }
    return tally;
  };

  test("finds the borders where the artists change", () => {
    const months = [
      ...Array.from({ length: 8 }, (_, i) => month({ a: 9 + (i % 3), b: 4 })),
      ...Array.from({ length: 6 }, (_, i) => month({ c: 9, d: 4 + (i % 2) })),
      ...Array.from({ length: 10 }, (_, i) => month({ e: 7 + (i % 3), a: 3 })),
    ];
    expect(findEras(months)).toEqual([
      { from: 0, to: 7 },
      { from: 8, to: 13 },
      { from: 14, to: 23 },
    ]);
  });

  test("does not divide steady listening, whatever the amount", () => {
    const months = Array.from({ length: 24 }, (_, i) =>
      month({ a: 5 * (1 + (i % 4)), b: 3 * (1 + (i % 4)), [`x${i}`]: 1 }),
    );
    expect(findEras(months)).toEqual([{ from: 0, to: 23 }]);
  });

  test("handles empty months and a short history", () => {
    expect(findEras([month({ a: 1 })])).toEqual([{ from: 0, to: 0 }]);
    const withGap = [
      ...Array.from({ length: 4 }, () => month({ a: 5 })),
      month({}),
      ...Array.from({ length: 4 }, () => month({ a: 5 })),
    ];
    expect(findEras(withGap)).toEqual([{ from: 0, to: 8 }]);
  });
});

test("the life report has artists per month, genres and first plays", () => {
  const start = dayOf(2023, 1, 1);
  const plays = Array.from({ length: 400 }, (_, i) =>
    play(onDay(start + i), i < 200 ? "old" : "new", i < 200 ? "a" : "b"),
  );
  const genre = {
    genre: "pop",
    label: "Pop",
    family: "pop" as const,
    weight: 1,
    source: "musicbrainz" as const,
    confidence: 1,
  };
  const report = lifeReport(
    historyOf(plays, { now: "2024-02-05T12:00:00Z" }),
    new Map([
      ["a", [genre]],
      ["b", [{ ...genre, genre: "rock", family: "rock" as const }]],
    ]),
  );
  expect(report.firstMonth).toBe("2023-01");
  expect(report.totals).toHaveLength(14);
  expect(report.totals[0]).toBe(31 * 3);
  expect(report.artists.map(({ id }) => id).sort()).toEqual(["a", "b"]);
  expect(report.families.map(({ family }) => family).sort()).toEqual([
    "pop",
    "rock",
  ]);
  expect(report.eras.map(({ artists }) => artists[0]!.id)).toEqual(["a", "b"]);
  expect(report.eras[1]).toMatchObject({ songIds: ["new"], family: "rock" });
  expect(report.firstPlays).toEqual([
    {
      artistId: "a",
      songId: "old",
      day: "2023-01-01",
      month: 0,
      fromStart: true,
    },
    {
      artistId: "b",
      songId: "new",
      day: dayKey(start + 200),
      month: 6,
      fromStart: false,
    },
  ]);
});

describe("rhythm", () => {
  test("a streak lives until a whole day without music is over", () => {
    const days = [1, 2, 3, 4, 10, 11].map((day) => ({ day }));
    expect(findStreaks(days, 12).current?.days).toBe(2);
    expect(findStreaks(days, 13).current).toBeUndefined();
    expect(findStreaks(days, 13).longest).toEqual({
      from: dayKey(1),
      to: dayKey(4),
      days: 4,
    });
  });

  test("puts plays into the local day and hour", () => {
    // Monday 23:30 UTC is Tuesday 0:30 in Berlin.
    const plays = Array.from({ length: 300 }, (_, i) =>
      play(`2024-01-${String(1 + (i % 30)).padStart(2, "0")}T23:30:00Z`, "x"),
    );
    const report = rhythmReport(
      historyOf(plays, { now: "2024-02-01T12:00:00Z" }),
    );
    expect(report.firstDay).toBe("2024-01-02");
    expect(report.days).toHaveLength(31);
    expect(report.days.slice(-2)).toEqual([30, 0]);
    expect(report.years[0]).toMatchObject({
      year: 2024,
      middle: 30,
      nightShare: 1,
      weekendShare: 8 / 30,
    });
    // Five Tuesdays with ten songs.
    expect(report.years[0]!.week[24]).toBe(150);
  });

  test("the clock leaves out plays from other countries", () => {
    const report = rhythmReport(
      historyOf([
        ...Array.from({ length: 290 }, (_, i) =>
          play(onDay(dayOf(2024, 1, 1) + (i % 29)), "x", "a", {
            country: "DE",
          }),
        ),
        ...Array.from({ length: 20 }, () =>
          play("2024-01-01T01:00:00Z", "x", "a", { country: "NZ" }),
        ),
      ]),
    );
    expect(report.years[0]).toMatchObject({ year: 2024, nightShare: 0 });
  });

  test("a few evenings do not make a rhythm", () => {
    const plays = Array.from({ length: 60 }, (_, i) =>
      play(onDay(dayOf(2024, 1, 1) + (i % 10)), "x"),
    );
    expect(rhythmReport(historyOf(plays)).years).toEqual([]);
  });

  test("the day of a night worker starts when the night shift is over", () => {
    // From 20:00 to 11:00 in local time.
    const plays = Array.from({ length: 50 * 16 }, (_, i) =>
      play(
        new Date(
          Date.UTC(2024, 0, 1, 19) +
            Math.floor(i / 16) * 24 * HOUR +
            (i % 16) * HOUR,
        ).toISOString(),
        "x",
      ),
    );
    const report = rhythmReport(historyOf(plays));
    expect(report.dayStart).toBeGreaterThan(11);
    expect(report.dayStart).toBeLessThan(20);
    // The middle of the shift, and not of the calendar day.
    expect(Math.floor(report.years[0]!.middle / 60)).toBe(3);
  });

  test("months without enough days have no season", () => {
    const { seasons } = rhythmReport(
      historyOf([play("2024-01-20T12:00:00Z", "x")], {
        now: "2024-03-02T12:00:00Z",
      }),
    );
    expect(seasons.map((value) => value !== null)).toEqual([
      false,
      true,
      ...Array<boolean>(10).fill(false),
    ]);
  });
});

describe("places", () => {
  const days = (country: string, from: number, count: number) =>
    Array.from({ length: count }, (_, i) => ({ country, day: from + i }));

  test("finds trips and joins their countries", () => {
    expect(
      findTrips([
        ...days("DE", 0, 100),
        ...days("FR", 100, 5),
        ...days("ES", 107, 3),
        ...days("DE", 110, 100),
        ...days("IT", 210, 1),
        ...days("DE", 211, 50),
      ]),
    ).toEqual([
      { countries: ["FR", "ES"], from: 100, to: 109 },
      { countries: ["IT"], from: 210, to: 210 },
    ]);
  });

  test("one day at home does not end a trip to the same country", () => {
    const trip = [
      ...days("DE", 0, 100),
      ...days("US", 100, 4),
      ...days("DE", 104, 1),
      ...days("US", 105, 4),
      ...days("DE", 109, 100),
    ];
    expect(findTrips(trip)).toEqual([
      { countries: ["US"], from: 100, to: 108 },
    ]);
  });

  test("a move to another country is not a trip", () => {
    expect(findTrips([...days("DE", 0, 500), ...days("AT", 500, 500)])).toEqual(
      [],
    );
  });

  test("says when too few plays have a country", () => {
    const plays = Array.from({ length: 300 }, (_, i) =>
      play(onDay(19_000 + i), "x", "a", i < 50 ? { country: "DE" } : {}),
    );
    expect(placesReport(historyOf(plays))).toMatchObject({
      enough: false,
      countries: [],
    });
  });

  test("ignores a single play through another country", () => {
    const first = dayOf(2023, 1, 1);
    const plays = Array.from({ length: 100 }, (_, i) => [
      play(onDay(first + i, "10:00:00"), "x", "a", { country: "DE" }),
      play(onDay(first + i, "11:00:00"), "x", "a", { country: "DE" }),
      play(onDay(first + i, "12:00:00"), "y", "a", {
        country: i === 50 ? "NL" : "DE",
      }),
    ]).flat();
    const report = placesReport(historyOf(plays));
    expect(report.trips).toEqual([]);
    expect(report.home).toBe("DE");
    expect(report.countries.map(({ code }) => code)).toEqual(["DE", "NL"]);
  });
});

describe("discovery", () => {
  test("new artists have stayed when they are played 90 days later", () => {
    const start = dayOf(2023, 1, 1);
    const at = (day: number, artist: string) =>
      play(onDay(start + day), artist, artist);
    const { plays, today } = historyOf(
      [
        ...Array.from({ length: 500 }, (_, i) => at(i, "always")),
        at(150, "stays"),
        at(250, "stays"),
        at(151, "goes"),
        at(490, "recent"),
      ],
      { now: onDay(start + 500) },
    );
    const months = newArtistsPerMonth({ plays, today, start });
    // The first months are left out: at the start, all artists are new.
    expect(months[0]!.month).toBe("2023-05");
    expect(months.find(({ month }) => month === "2023-05")).toEqual({
      month: "2023-05",
      found: 1,
      stayed: 1,
    });
    expect(months.find(({ month }) => month === "2023-06")).toMatchObject({
      found: 1,
      stayed: 0,
    });
    expect(months.at(-1)).toMatchObject({ found: 1, stayed: null });
  });

  test("a comeback needs a year with other music", () => {
    const block = (artist: string, from: number, count: number) =>
      Array.from({ length: count }, (_, i) => ({ artist, day: from + i }));
    const plays = [
      ...block("back", 0, 30),
      ...block("other", 30, 400),
      ...block("back", 450, 20),
      // Everybody is silent for more than a year.
      ...block("other", 1000, 20),
      ...block("back", 1100, 20),
    ];
    expect(findComebacks(plays)).toEqual([
      {
        artistId: "back",
        gapDays: 421,
        left: dayKey(29),
        returned: dayKey(450),
        playsBefore: 30,
        playsAfter: 40,
      },
    ]);
  });

  test("finds forgotten songs, one-hit loves and obsessions", () => {
    const now = "2024-06-01T12:00:00Z";
    const loved = Array.from({ length: 16 }, (_, i) =>
      play(onDay(dayOf(2022, 1, 1) + i), "loved", "one-hit"),
    );
    const today = Array.from({ length: 6 }, (_, i) =>
      play(`2024-05-30T1${i}:00:00Z`, "obsession", "b"),
    );
    const report = discoveryReport(historyOf([...loved, ...today], { now }));
    expect(report.forgotten).toEqual([
      { songId: "loved", plays: 16, lastDay: "2022-01-16" },
    ]);
    expect(report.oneHits).toEqual([
      { songId: "loved", plays: 16, share: 1 },
      { songId: "obsession", plays: 6, share: 1 },
    ]);
    expect(report.obsessions).toEqual([
      { songId: "obsession", day: "2024-05-30", plays: 6 },
    ]);
    expect(report.skips).toBeUndefined();
  });

  test("says which songs are always or never skipped", () => {
    const details = { msPlayed: 3 * MINUTE };
    const day = dayOf(2024, 1, 1);
    const plays = [
      ...Array.from({ length: 30 }, (_, i) =>
        play(onDay(day + i), "never", "a", details),
      ),
      play(onDay(day), "always", "b", details),
    ];
    const { skips } = discoveryReport(
      historyOf(plays, { skips: Array<string>(60).fill("always") }),
    );
    expect(skips).toEqual({
      always: [{ songId: "always", skips: 60, starts: 61 }],
      never: [{ songId: "never", starts: 30 }],
    });
  });
});

describe("records", () => {
  test("a session ends after 30 minutes of silence", () => {
    const { plays } = historyOf([
      play("2024-01-01T10:00:00Z", "x"),
      // Starts exactly 30 minutes after the end of the first play.
      play("2024-01-01T10:33:00Z", "y"),
      play("2024-01-01T11:07:00Z", "z"),
    ]);
    expect(findSessions(plays).map((s) => s.plays.length)).toEqual([2, 1]);
  });

  test("a loop without real times is not an endless session", () => {
    const loop = Array.from({ length: 50 }, (_, i) =>
      play(
        new Date(Date.UTC(2024, 0, 1) + i * 3 * MINUTE).toISOString(),
        "loop",
      ),
    );
    const longest = (plays: StoredPlay[]) =>
      Math.max(
        ...findSessions(historyOf(plays).plays).map((s) => s.plays.length),
      );
    expect(longest(loop)).toBe(20);
    expect(longest(loop.map((p) => ({ ...p, msPlayed: p.durationMs })))).toBe(
      50,
    );
  });

  test("finds the records and the milestones", () => {
    const first = dayOf(2024, 1, 1);
    const daily = Array.from({ length: 1100 }, (_, i) =>
      play(
        new Date(
          Date.UTC(2024, 0, 1, 7) +
            Math.floor(i / 50) * 24 * HOUR +
            (i % 50) * MINUTE,
        ).toISOString(),
        `s${i % 50}`,
        `a${i % 10}`,
      ),
    );
    // Wednesday 5:30 and the night to Saturday 4:10, in local time.
    const plays = [
      ...daily,
      play("2024-02-07T04:30:00Z", "early"),
      ...Array.from({ length: 12 }, (_, i) =>
        play(
          new Date(Date.UTC(2024, 1, 9, 22) + i * 28 * MINUTE).toISOString(),
          "night",
        ),
      ),
    ];
    const report = recordsReport(
      historyOf(plays, { now: "2024-02-10T12:00:00Z" }),
    );
    const byKind = Object.fromEntries(
      report.records.map((record) => [record.kind, record]),
    );
    expect(byKind["longest-streak"]).toMatchObject({
      day: dayKey(first),
      days: 22,
    });
    expect(byKind["earliest-morning"]).toMatchObject({
      day: "2024-02-07",
      minute: 5 * 60 + 30,
    });
    expect(byKind["latest-night"]).toMatchObject({
      day: "2024-02-10",
      startMinute: 23 * 60,
      minute: 4 * 60 + 8,
      songId: "night",
    });
    expect(byKind["song-in-a-row"]).toMatchObject({ plays: 12 });
    expect(byKind["most-artists"]).toMatchObject({ artists: 10 });
    expect(report.milestones.map((milestone) => milestone.play)).toEqual([
      1, 100, 250, 500, 1000,
    ]);
    expect(report.next).toMatchObject({ play: 2500, left: 2500 - 1113 });
  });
});

describe("stored reports", () => {
  const storePlay = (owner: User["_id"], at: string, track = "t1") =>
    InfosModel.create({
      ...play(at, track, "artist"),
      owner,
      albumId: "album",
      artistIds: ["artist"],
    });

  async function createHistory() {
    const { user, userId } = await createTestUser();
    await ArtistModel.create({ id: "artist", name: "Artist", images: [] });
    await AlbumModel.create({
      id: "album",
      name: "Album",
      artists: ["artist"],
      images: [{ url: "cover", width: 1, height: 1 }],
    });
    await TrackModel.create({
      id: "t1",
      name: "Song",
      album: "album",
      artists: ["artist"],
    });
    return { user: user.toObject<User>(), userId };
  }

  test("are computed again after a new play", async () => {
    const { user } = await createHistory();
    expect(await getReport(user, "records")).toEqual({
      updating: false,
      artists: {},
      songs: {},
    });

    await storePlay(user._id, "2024-01-01T10:00:00Z");
    await refreshAll();
    const first = await getReport(user, "records");
    expect(first).toMatchObject({ updating: false, report: { total: 1 } });
    expect(first.songs.t1).toEqual({
      id: "t1",
      name: "Song",
      images: [{ url: "cover", width: 1, height: 1 }],
      artistId: "artist",
      artistName: "Artist",
    });
    expect(await refreshAll()).toBe("0 of 1 users updated");

    await storePlay(user._id, "2024-01-01T11:00:00Z");
    // The old report is there at once, and the new one follows.
    expect(await getReport(user, "records")).toMatchObject({
      updating: true,
      report: { total: 1 },
    });
    await expect
      .poll(() => getReport(user, "records"))
      .toMatchObject({ updating: false, report: { total: 2 } });
  });

  test("are deleted with the user", async () => {
    const { user, userId } = await createHistory();
    await storePlay(user._id, "2024-01-01T10:00:00Z");
    await refreshAll();
    expect(await InsightReportModel.countDocuments()).toBe(5);
    await deleteUser(userId);
    expect(await InsightReportModel.countDocuments()).toBe(0);
  });

  test("a day has the plays of the local day only", async () => {
    const { user } = await createHistory();
    await storePlay(user._id, "2023-12-31T22:59:00Z");
    await storePlay(user._id, "2023-12-31T23:00:00Z");
    await storePlay(user._id, "2024-01-01T22:59:59Z");
    await storePlay(user._id, "2024-01-01T23:00:00Z");
    const day = await getDay(user, "2024-01-01");
    expect(day.plays.map(({ minute }) => minute)).toEqual([0, 24 * 60 - 1]);
    expect(day.ms).toBe(6 * MINUTE);
  });

  test("on this day shows former years, and 29 February only leap years", async () => {
    const { user } = await createHistory();
    await storePlay(user._id, "2020-02-29T12:00:00Z");
    await storePlay(user._id, "2021-03-01T12:00:00Z");
    await storePlay(user._id, "2024-02-29T12:00:00Z");
    const leapDay = await getOnThisDay(user, "2024-02-29");
    expect(leapDay.years.map(({ date }) => date)).toEqual(["2020-02-29"]);
    const march = await getOnThisDay(user, "2024-03-01");
    expect(march.years).toEqual([
      {
        year: 2021,
        date: "2021-03-01",
        plays: 1,
        ms: 3 * MINUTE,
        songs: [{ songId: "t1", plays: 1 }],
      },
    ]);
  });
});
