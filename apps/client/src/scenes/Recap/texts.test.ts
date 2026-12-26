import { afterEach, expect, test } from "vitest";

import { setLocale } from "../../services/locale";
import {
  formatDuration,
  formatHour,
  formatSpan,
  nameOfWeekday,
  periodTitle,
} from "./format";
import { describeUsual, ROLE_TEXTS } from "./roles";
import { describeMilestone } from "./slides/topSong";
import { fitText } from "./story/fitText";

const HOUR = 3_600_000;

afterEach(() => setLocale("en-US"));

test("writes how long the music would last", () => {
  expect(formatDuration(0.7 * HOUR)).toBe("42 minutes");
  expect(formatDuration(HOUR)).toBe("1 hour");
  // For a light listener, half an hour is much.
  expect(formatDuration(1.53 * HOUR)).toBe("1.5 hours");
  expect(formatDuration(17.4 * HOUR)).toBe("17 hours");
  expect(formatDuration(100 * HOUR)).toBe("4 days and 4 hours");
});

test("a span over New Year has both years", () => {
  expect(formatSpan("2026-03-06", "2026-04-04")).toBe(
    "from March 6 to April 4, 2026",
  );
  expect(formatSpan("2025-11-02", "2026-12-25")).toBe(
    "from November 2, 2025 to December 25, 2026",
  );
});

test("days, hours and months follow the language", () => {
  setLocale("de-AT");
  expect(periodTitle("2026-01")).toBe("Jänner 2026");
  expect(nameOfWeekday(6)).toBe("Sonntag");
  expect(formatHour(17)).toBe("17:00");
  setLocale("en-CA");
  expect(formatHour(17).replace("\u202f", " ")).toBe("5:00 pm");
  expect(ROLE_TEXTS["early-bird"].trait).not.toContain("a.m.");
});

test("a milestone of the song belongs to the time of the recap", () => {
  const recap = {
    start: "2026-01-01T00:00:00.000Z",
    end: "2027-01-01T00:00:00.000Z",
    timezone: "UTC",
  };
  const song = (at: string, count = 100, playsEver = 219) =>
    describeMilestone(
      { plays: 108, playsEver, milestones: [{ count, at }] } as Parameters<
        typeof describeMilestone
      >[0],
      recap,
    );
  expect(song("2025-12-15T10:00:00.000Z")).toBeUndefined();
  expect(song("2026-03-05T10:00:00.000Z", 10)).toBeUndefined();
  expect(song("2026-03-05T10:00:00.000Z")).toBe(
    "Counted over all years, play number 100 came on March 5, 2026.",
  );
  expect(song("2026-03-05T10:00:00.000Z", 100, 108)).toBe(
    "Play number 100 came on March 5, 2026.",
  );
});

test("a habit that is the same each year is not explained by itself", () => {
  const trait = { role: "loop-pilot", value: 0.82, score: 1 } as const;
  expect(describeUsual({ ...trait, usual: 0.86 }, true)).toBe(
    "about the same as always",
  );
  expect(describeUsual({ ...trait, usual: 0.4 }, true)).toBe("usually 40%");
  // Without other years, it is our guess and not the user's own habit.
  expect(describeUsual({ ...trait, usual: 0.8 }, false)).toBe("usually 80%");
});

test("letters of other scripts are wider than those of our font", () => {
  const size = (text: string) =>
    fitText(text, { width: 50, height: 40, max: 40 });
  expect(size("٢٣٩")).toBeLessThan(size("239"));
  expect(size("Ленинград")).toBeLessThan(size("Leningrad"));
  // The invisible marks around a name have no width.
  expect(size("\u2068فيروز\u2069")).toBe(size("فيروز"));
});
