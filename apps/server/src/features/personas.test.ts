import { Server } from "http";
import { AddressInfo } from "net";

import { sign } from "jsonwebtoken";
import mongoose from "mongoose";
import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";

import { createTestUser } from "../../test/helpers";
import {
  createPersona,
  PERSONA_NAMES,
  PersonaName,
  storePersona,
} from "../../test/personas";
import { app } from "../app";
import { storeInUser } from "../database";
import { PrivateDataModel } from "../database/Models";
import { INSIGHT_REPORTS } from "../database/schemas/insights";
import { weekendOf } from "../tools/dayRhythm";
import { getReport, refreshAll, Reports } from "./insights/reports";
import { getRecap, getRecapPeriods, Recap, RecapSlide } from "./recap";

// The app is used by people who listen in very different ways. These tests
// compute everything for each persona, and check what must hold for all.

/** Another test can keep the database busy, this one alone takes a second. */
vi.setConfig({ testTimeout: 60_000 });

const DAY = 24 * 3_600_000;
const SECRET = "secret";
let server: Server;

beforeAll(async () => {
  server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
});

afterAll(() => new Promise((resolve) => server.close(resolve)));

afterEach(() => {
  vi.useRealTimers();
});

/** Fields that are a part of something. */
const SHARE = /share|coverage|overlap|measured/i;

/** Finds numbers and texts that no page could show. */
function findNonsense(value: unknown, path = ""): string[] {
  if (typeof value === "number") {
    const isShare =
      SHARE.test(path.split(".").at(-1)!) ||
      /shares\.\w+$/.test(path) ||
      /control\.\d+\.(shuffle|chosen)$/.test(path);
    return !Number.isFinite(value) || (isShare && (value < 0 || value > 1.0001))
      ? [`${path} is ${value}`]
      : [];
  }
  if (typeof value === "string") {
    return /\b(undefined|NaN|null|Infinity)\b/.test(value) || value === ""
      ? [`${path} is "${value}"`]
      : [];
  }
  if (value instanceof Date || value === null || typeof value !== "object") {
    return [];
  }
  return Object.entries(value).flatMap(([key, entry]) =>
    findNonsense(entry, `${path}.${key}`),
  );
}

async function signIn(name: PersonaName, now: number) {
  vi.useFakeTimers({ toFake: ["Date"], now });
  const persona = createPersona(name, now);
  const { user: created, userId } = await createTestUser(name);
  await storeInUser("_id", created._id, {
    "settings.timezone": persona.timezone,
    firstListenedAt: persona.plays[0]!.played_at,
  } as object);
  const user = (await storeInUser("_id", created._id, {}))!;
  await storePersona(mongoose.connection.db!, persona, user._id);
  await PrivateDataModel.create({ jwtPrivateKey: SECRET });
  const cookie = `token=${sign({ userId }, SECRET)}`;
  const get = async (path: string, params: Record<string, string> = {}) => {
    const { port } = server.address() as AddressInfo;
    const url = `http://127.0.0.1:${port}${path}?${new URLSearchParams(params)}`;
    const response = await fetch(url, { headers: { cookie } });
    expect(response.status, path).toBe(200);
    return response.json();
  };
  return { user, persona, get };
}

type SignedIn = Awaited<ReturnType<typeof signIn>>;

async function readReports({ user }: SignedIn) {
  await refreshAll();
  const reports: Partial<Record<keyof Reports, unknown>> = {};
  for (const name of INSIGHT_REPORTS) {
    const answer = await getReport(user, name);
    expect(answer.updating).toBe(false);
    reports[name] = answer.report;
    // Each name that the page shows is known.
    expect(findNonsense(answer.report, name)).toEqual([]);
    expect(findNonsense(answer.artists)).toEqual([]);
    expect(findNonsense(answer.songs)).toEqual([]);
  }
  return reports as Reports;
}

async function readRecaps({ user }: SignedIn) {
  const periods = await getRecapPeriods(user);
  const ids = [
    ...(periods.all ? ["all"] : []),
    ...[...periods.years, ...periods.months].map(({ period }) => period),
  ];
  const recaps: Record<string, Recap> = {};
  for (const id of ids) {
    recaps[id] = await getRecap(user, id);
  }
  return recaps;
}

const find = <K extends RecapSlide["kind"]>(
  recap: Recap | undefined,
  kind: K,
) =>
  recap?.slides.find(
    (slide): slide is Extract<RecapSlide, { kind: K }> => slide.kind === kind,
  );

/** What must be true for each story of each user. */
function checkRecap(recap: Recap, firstDay: string) {
  expect(findNonsense(recap.slides, recap.period)).toEqual([]);
  const kinds = recap.slides.map((slide) => slide.kind);
  expect(new Set(kinds).size, "a slide comes once").toBe(kinds.length);
  expect(kinds.slice(0, 2)).toEqual(["opening", "minutes"]);
  expect(kinds.at(-1)).toBe("summary");

  const calendar = find(recap, "calendar");
  if (calendar) {
    // Days before the first play are not days without music.
    expect(calendar.first >= firstDay).toBe(true);
    expect(calendar.totalDays).toBeGreaterThanOrEqual(calendar.activeDays);
    expect(calendar.cells.length).toBeGreaterThanOrEqual(3);
  }
  for (const [slide, list] of [
    ["topSongs", find(recap, "topSongs")?.songs],
    ["topArtists", find(recap, "topArtists")?.artists],
  ] as const) {
    if (list) {
      expect(list.length, slide).toBeGreaterThanOrEqual(3);
      // One play does not make a favourite.
      expect(list[0]!.plays, slide).toBeGreaterThanOrEqual(2);
    }
  }
  const chapters = find(recap, "chapters")?.chapters;
  if (chapters) {
    expect(chapters[0]!.from >= firstDay).toBe(true);
    const names = chapters.map(({ artists }) => artists[0]!.name);
    expect(new Set(names).size).toBe(names.length);
  }
  for (const { plays } of find(recap, "discovery")?.top ?? []) {
    expect(plays).toBeGreaterThanOrEqual(2);
  }
  const previous =
    find(recap, "versus")?.previous ?? find(recap, "minutes")?.previous?.period;
  if (previous) {
    // The data covers the time before, so that a comparison is fair.
    const start =
      previous.length === 4 ? `${previous}-01-01` : `${previous}-01`;
    const reserve = previous.length === 4 ? 37 : 4;
    expect(Date.parse(firstDay)).toBeLessThanOrEqual(
      Date.parse(start) + reserve * DAY,
    );
  }
  const lateNight = find(recap, "lateNight");
  if (lateNight && calendar) {
    // It is remarkable, and not the usual time.
    expect(lateNight.nights).toBeLessThanOrEqual(calendar.activeDays / 2);
  }
}

/** The requests of the home page and of the statistics. */
async function readPages({ persona, get }: SignedIn, now: number) {
  const first = persona.plays[0]!.played_at.getTime();
  for (const start of [now - 25 * DAY, first - DAY]) {
    const range = {
      start: new Date(start).toISOString(),
      end: new Date(now).toISOString(),
    };
    const total = persona.plays.filter(
      ({ played_at: at }) => at.getTime() >= start && at.getTime() <= now,
    ).length;
    for (const timeSplit of ["hour", "day", "month", "year", "all"]) {
      // 4 years of hours are not a chart of the app.
      if (timeSplit === "hour" && start !== now - 25 * DAY) {
        continue;
      }
      const songs = await get("/spotify/songs_per", { ...range, timeSplit });
      const time = await get("/spotify/time_per", { ...range, timeSplit });
      const artists = await get("/spotify/different_artists_per", {
        ...range,
        timeSplit,
      });
      for (const answer of [songs, time, artists]) {
        expect(findNonsense(answer, timeSplit)).toEqual([]);
      }
      expect(
        songs.reduce(
          (sum: number, { count }: { count: number }) => sum + count,
          0,
        ),
      ).toBe(total);
    }
    for (const path of [
      "/spotify/time_per_hour_of_day",
      "/spotify/feat_ratio",
      "/spotify/album_date_ratio",
      "/spotify/top/sessions",
      "/spotify/top/hour-repartition/songs",
      "/spotify/top/hour-repartition/albums",
      "/spotify/top/hour-repartition/artists",
    ]) {
      const answer = await get(path, { ...range, timeSplit: "all" });
      // Null: there is no first and last play of an unknown album.
      expect(findNonsense(answer, path)).toEqual([]);
    }
    for (const list of ["songs", "artists", "albums"]) {
      const top = await get(`/spotify/top/${list}`, {
        ...range,
        nb: "20",
        offset: "0",
        sortKey: "count",
      });
      expect(top.length > 0, `${list} since ${range.start}`).toBe(total > 0);
      expect(findNonsense(top, list)).toEqual([]);
    }
  }
  await get("/insights/on-this-day");
  await get("/genres/map");
}

type Results = { reports: Reports; recaps: Record<string, Recap> };

const CURRENT_YEAR = "2026";
const recordKinds = ({ records }: Reports["records"]) =>
  records.map(({ kind }) => kind);

/** What is special about a persona. */
const EXPECTED: Record<PersonaName, (results: Results) => void> = {
  "first-play": ({ reports, recaps }) => {
    expect(recaps).toEqual({});
    // One play is no record.
    expect(recordKinds(reports.records)).toEqual(["longest-session"]);
    expect(reports.discovery.oneHits).toEqual([]);
  },
  today: ({ reports, recaps }) => {
    expect(reports.rhythm.years).toEqual([]);
    expect(reports.rhythm.seasons.every((value) => value === null)).toBe(true);
    expect(find(recaps["2026-06"], "clock")).toBeUndefined();
    expect(find(recaps["2026-06"], "topArtists")).toBeDefined();
  },
  newcomer: ({ reports, recaps }) => {
    const recap = recaps[CURRENT_YEAR];
    expect(find(recap, "minutes")?.previous).toBeUndefined();
    expect(find(recap, "topSongs")).toBeDefined();
    // Nobody knows whether these were really the first times.
    expect(find(recap, "opening")?.firstHeardAt).toBeUndefined();
    expect(find(recap, "discovery")).toBeUndefined();
    expect(find(recap, "calendar")).toBeUndefined();
    expect(reports.records.next?.day).toBeUndefined();
    expect(reports.places.enough).toBe(false);
  },
  light: ({ reports, recaps }) => {
    // Two songs a week still make a story.
    for (const year of ["2024", "2025"]) {
      const kinds = recaps[year]!.slides.map(({ kind }) => kind);
      expect(kinds).toEqual(
        expect.arrayContaining(["topSongs", "topArtists", "clock", "role"]),
      );
      expect(kinds.length).toBeGreaterThanOrEqual(9);
    }
    expect(reports.rhythm.years.length).toBeGreaterThanOrEqual(2);
    expect(reports.records.milestones.length).toBeGreaterThanOrEqual(3);
    expect(reports.discovery.concentration.byYear.length).toBeGreaterThan(0);
  },
  superfan: ({ recaps }) => {
    // Fans of one artist do not tell when they grew up.
    expect(find(recaps[CURRENT_YEAR], "earAge")).toBeUndefined();
    expect(find(recaps[CURRENT_YEAR], "chapters")).toBeUndefined();
    expect(find(recaps[CURRENT_YEAR], "standingDate")).toBeUndefined();
    expect(
      find(recaps[CURRENT_YEAR], "topArtists")?.artists[0]!.share,
    ).toBeGreaterThan(0.5);
  },
  classical: ({ recaps }) => {
    for (const recap of Object.values(recaps)) {
      expect(find(recap, "earAge")).toBeUndefined();
    }
  },
  kpop: () => {},
  country: ({ recaps }) => {
    // Only on the way to work and back.
    const { hours } = find(recaps["2025"], "clock")!;
    expect(hours.slice(10, 15).every((ms) => ms === 0)).toBe(true);
    expect(find(recaps["2025"], "lateNight")).toBeUndefined();
  },
  nightshift: ({ reports, recaps }) => {
    expect(reports.rhythm.dayStart).toBeGreaterThan(11);
    expect(reports.rhythm.dayStart).toBeLessThan(20);
    expect(recordKinds(reports.records)).not.toContain("latest-night");
    expect(recordKinds(reports.records)).not.toContain("earliest-morning");
    for (const recap of Object.values(recaps)) {
      expect(find(recap, "lateNight")).toBeUndefined();
    }
  },
  background: ({ recaps }) => {
    // From evening to morning: no three hours are the peak of the day.
    expect(find(recaps[CURRENT_YEAR], "clock")).toBeUndefined();
    expect(find(recaps[CURRENT_YEAR], "skips")).toBeUndefined();
  },
  parent: () => {},
  explorer: ({ reports, recaps }) => {
    // Nothing is repeated, so there are no favourites.
    expect(reports.life.firstPlays).toEqual([]);
    for (const { slides } of Object.values(recaps)) {
      const kinds = slides.map(({ kind }) => kind);
      expect(kinds).not.toContain("chapters");
      expect(kinds).not.toContain("versus");
    }
    for (const record of reports.records.records) {
      if ("artistPlays" in record) {
        expect(record.artistPlays, record.kind).toBe(1);
      }
    }
    const recap = recaps[CURRENT_YEAR];
    expect(find(recap, "topSongs")).toBeUndefined();
    expect(find(recap, "quiz")).toBeUndefined();
    expect(find(recap, "race")).toBeUndefined();
    expect(find(recap, "discovery")?.top).toEqual([]);
    expect(find(recap, "summary")?.songs).toEqual([]);
    expect(find(recap, "role")?.role).toBe("cartographer");
  },
  gap: ({ reports, recaps }) => {
    const silence = reports.records.records.find(
      ({ kind }) => kind === "longest-silence",
    );
    expect(silence).toMatchObject({ kind: "longest-silence" });
    expect((silence as { days: number }).days).toBeGreaterThan(3 * 365);
    // There is no year right before to compare with.
    const back = Object.keys(recaps).find(
      (id) => id.length === 4 && !recaps[String(Number(id) - 1)],
    );
    expect(find(recaps[back!], "versus")).toBeUndefined();
  },
  traveller: ({ reports, recaps }) => {
    expect(reports.places.home).toBeUndefined();
    // The clock of the settings is not the one that the user saw.
    expect(reports.rhythm.years).toEqual([]);
    expect(recordKinds(reports.records)).not.toContain("latest-night");
    for (const recap of Object.values(recaps)) {
      expect(find(recap, "clock")).toBeUndefined();
      expect(find(recap, "sky")).toBeUndefined();
    }
    const travel = find(recaps["2025"], "travel");
    expect(travel?.home).toBeUndefined();
    expect(travel?.countries.length).toBeGreaterThan(5);
  },
  rtl: () => {
    expect(weekendOf("Africa/Cairo")).toEqual([4, 5]);
  },
  podcasts: ({ reports, recaps }) => {
    expect(reports.discovery.release.coverage).toBe(0);
    for (const recap of Object.values(recaps)) {
      expect(
        find(recap, "albums")?.albums.map(({ name }) => name) ?? [],
      ).not.toContain("Unknown album");
      expect(find(recap, "genres")).toBeUndefined();
      expect(find(recap, "earAge")).toBeUndefined();
    }
  },
};

test.each(PERSONA_NAMES)("everything makes sense for: %s", async (name) => {
  // A Wednesday in the middle of a year and of a month.
  const now = Date.parse("2026-06-17T21:00:00Z");
  const signedIn = await signIn(name, now);
  const reports = await readReports(signedIn);
  const recaps = await readRecaps(signedIn);
  for (const recap of Object.values(recaps)) {
    checkRecap(recap, reports.life.firstMonth.slice(0, 7));
  }
  await readPages(signedIn, now);
  EXPECTED[name]({ reports, recaps });
});

test.each(["newcomer", "light", "kpop", "traveller"] as const)(
  "the first hours of a year make sense for: %s",
  async (name) => {
    const now = Date.parse("2026-01-01T02:00:00Z");
    const signedIn = await signIn(name, now);
    const { life } = await readReports(signedIn);
    for (const recap of Object.values(await readRecaps(signedIn))) {
      checkRecap(recap, life.firstMonth);
    }
    await readPages(signedIn, now);
  },
);
