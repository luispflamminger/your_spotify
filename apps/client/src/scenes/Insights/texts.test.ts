import { afterEach, expect, test } from "vitest";

import { PersonalRecord } from "../../services/apis/insights";
import { setLocale } from "../../services/locale";
import { formatClock, formatDays, nameOfMonth, nameOfWeekday } from "./dates";
import { findNarrowest } from "./Discovery";
import { describe } from "./Records";
import { describeSeasons, findPeak, getShift } from "./rhythmText";
import { nameWidth, niceHours } from "./River";
import { assignColors } from "./streams";

afterEach(() => setLocale("en-US"));

/** Minutes per hour of a week, from Monday 0:00. */
const weekOf = (minutes: (weekday: number, hour: number) => number) =>
  Array.from({ length: 7 * 24 }, (_, index) =>
    minutes(Math.floor(index / 24), index % 24),
  );

test("the strongest hour has a weekday only if this day is different", () => {
  const sundays = weekOf((day, hour) => (day === 6 && hour === 11 ? 9000 : 0));
  expect(findPeak(sundays)).toEqual({ weekday: 6, hour: 11 });

  // Every evening the same, a little more on Tuesday.
  const evenings = weekOf((day, hour) =>
    hour === 21 ? (day === 1 ? 1050 : 1000) : hour === 20 ? 400 : 0,
  );
  expect(findPeak(evenings)).toEqual({ hour: 21 });

  // Ten hours of music in all: one evening is chance.
  const few = weekOf((day, hour) => (day === 3 && hour === 19 ? 600 : 0));
  expect(findPeak(few)).toEqual({ hour: 19 });
});

test("no hour is the strongest if the music never stops", () => {
  const allNight = weekOf((day, hour) =>
    hour >= 20 || hour < 10 ? 900 + ((day * 7 + hour) % 5) * 10 : 0,
  );
  expect(findPeak(allNight)).toBeUndefined();
});

test("a shift over midnight is a short one", () => {
  expect(getShift(23 * 60 + 50, 10)).toBe(20);
  expect(getShift(10, 23 * 60 + 50)).toBe(-20);
  expect(getShift(600, 660)).toBe(60);
});

test("seasons need enough months and a difference", () => {
  const year = (minutes: (month: number) => number | null) =>
    Array.from({ length: 12 }, (_, month) => minutes(month));
  expect(describeSeasons(year((m) => (m < 5 ? 60 : null)))).toBeUndefined();
  expect(describeSeasons(year((m) => 60 + m / 2))).toBe(
    "All months have about the same amount of music.",
  );
  expect(describeSeasons(year((m) => (m === 6 ? 120 : 30)))).toMatch(
    /^July has the most music, with about 60 h\. \w+ has the least, with 15 h\.$/,
  );
});

test("a most loyal year must be alone", () => {
  const year = (number: number, artistsForHalf: number) => ({
    year: number,
    artists: 12,
    artistsForHalf,
  });
  expect(findNarrowest([year(2024, 3), year(2025, 3)])).toBeUndefined();
  expect(findNarrowest([year(2024, 3)])).toBeUndefined();
  expect(findNarrowest([year(2024, 5), year(2025, 3)])?.year).toBe(2025);
});

test("an artist with one play is not in front of the others", () => {
  const record = (kind: PersonalRecord["kind"], artistPlays: number) =>
    describe(
      { kind, day: "2026-01-23", ms: 1, plays: 11, artists: 11, artistPlays },
      "Low Tide",
    ).detail;
  expect(record("longest-session", 1)).toBe("11 plays without a longer break.");
  expect(record("longest-session", 4)).toContain("Low Tide played most.");
  expect(record("biggest-day", 1)).toBe("11 plays.");
  expect(record("biggest-day", 4)).toBe("11 plays, with Low Tide in front.");
  expect(record("most-new-artists", 1)).toBe("Low Tide was one of them.");
});

test("days and clocks follow the language", () => {
  setLocale("de-DE");
  expect(formatDays("2026-03-05", "2026-04-02")).toBe("5. März – 2. Apr. 2026");
  expect(nameOfWeekday(0)).toBe("Montag");
  expect(nameOfMonth(4, "short")).toBe("Mai");
  expect(formatClock(17 * 60 + 5)).toBe("17:05");
});

test("the scale of the streams is a small part of them", () => {
  // The highest month has so many hours.
  for (const hours of [0.2, 0.9, 3, 40, 400]) {
    expect(niceHours(hours)).toBeLessThanOrEqual(hours / 6);
  }
  expect(niceHours(1.2)).toBeCloseTo(1 / 6);
});

test("two artists of the same time never have the same colour", () => {
  const streams = (size: number, months: (index: number) => number[]) =>
    Array.from({ length: size }, (_, index) => ({
      id: `artist-${index}`,
      months: months(index),
    }));
  // Twelve artists, all of them played in each month.
  const together = assignColors(streams(12, (i) => [30 - i, 30 - i, 30 - i]));
  expect(together.size).toBe(8);
  expect(new Set(together.values()).size).toBe(8);

  // One after the other, colours come back.
  const apart = assignColors(
    streams(12, (i) =>
      Array.from({ length: 36 }, (_, month) => (month === i * 3 ? 50 : 0)),
    ),
  );
  expect(apart.size).toBe(12);
});

test("names in Korean and Japanese need more space in the river", () => {
  expect(nameWidth("에스파")).toBe(3);
  expect(nameWidth("米津玄師")).toBe(4);
  expect(nameWidth("aespa")).toBeLessThan(3);
  // The marks around a name from right to left are not visible.
  expect(nameWidth("\u2068فيروز\u2069")).toBe(nameWidth("فيروز"));
});
