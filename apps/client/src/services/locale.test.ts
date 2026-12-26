import { afterEach, expect, test } from "vitest";

import {
  formatDecimal,
  formatListening,
  formatPlural,
  formatShare,
} from "../ui/format";
import { DateFormatter } from "./date";
import {
  dateFormat,
  formatTimeOfDay,
  getFirstWeekday,
  getWeekdays,
  getWeekOptions,
  setLocale,
} from "./locale";

afterEach(() => setLocale("en-US"));

/** Spaces that do not break look like all others. */
const plain = (text: string) => text.replace(/[\u00a0\u202f]/g, " ");

test.each([
  ["en-US", "5:00 PM", "7:05 AM"],
  ["en-GB", "17:00", "7:05"],
  ["de-DE", "17:00", "7:05"],
  ["es-ES", "17:00", "7:05"],
  ["ja-JP", "17:00", "7:05"],
  ["ko-KR", "오후 5:00", "오전 7:05"],
  // Not "5:00 p.m.", which ends a sentence twice.
  ["en-CA", "5:00 pm", "7:05 am"],
])("the clock of %s", (language, evening, morning) => {
  setLocale(language);
  const at = (hour: number, minute = 0) =>
    plain(
      formatTimeOfDay(Date.UTC(2024, 0, 1, hour, minute), { timeZone: "UTC" }),
    );
  expect(at(17)).toBe(evening);
  expect(at(7, 5)).toBe(morning);
  expect(plain(DateFormatter.fromNumberToTime(17))).toBe(evening);
});

test.each([
  ["de-DE", "12.480 plays", "34 %", "1,5", "1.204 h"],
  ["fr-FR", "12 480 plays", "34 %", "1,5", "1 204 h"],
  ["en-IN", "12,480 plays", "34%", "1.5", "1,204 h"],
  ["ar-EG", "١٢٬٤٨٠ plays", "٣٤٪", "١٫٥", "١٬٢٠٤ h"],
])("the numbers of %s", (language, plays, share, decimal, time) => {
  setLocale(language);
  expect(plain(formatPlural(12_480, "play"))).toBe(plays);
  expect(plain(formatShare(0.336)).replace("\u061c", "")).toBe(share);
  expect(formatDecimal(1.5)).toBe(decimal);
  expect(plain(formatListening(1204 * 3_600_000))).toBe(time);
});

test.each([
  ["en-US", 6],
  ["pt-BR", 6],
  ["ja-JP", 6],
  ["ko-KR", 6],
  ["ar-EG", 5],
  ["en-GB", 0],
  ["de-DE", 0],
])("the week of %s begins on day %d", (language, first) => {
  setLocale(language);
  expect(getFirstWeekday()).toBe(first);
  expect(getWeekdays()[0]).toBe(first);
  expect(getWeekdays().toSorted()).toEqual([0, 1, 2, 3, 4, 5, 6]);
  // For date-fns, where 0 is Sunday.
  expect(getWeekOptions().weekStartsOn).toBe((first + 1) % 7);
});

test.each(["th-TH", "fa-IR", "ar-SA"])(
  "the years of %s are those of the rest of the app",
  (language) => {
    setLocale(language);
    const year = dateFormat({ year: "numeric", numberingSystem: "latn" });
    expect(year.format(new Date("2026-06-17"))).toContain("2026");
  },
);
