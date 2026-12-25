import { expect, test } from "vitest";

import {
  formatListening,
  formatPlural,
  formatRelative,
  formatShare,
  formatTrackLength,
} from "./format";

const MINUTE = 60_000;

test.each([
  [42 * MINUTE, "42 min"],
  [59.6 * MINUTE, "1 h"],
  [179.7 * MINUTE, "3 h"],
  [185 * MINUTE, "3 h 5 min"],
  [1204.2 * 60 * MINUTE, "1,204 h"],
])("writes %d ms of listening as %s", (ms, text) => {
  expect(formatListening(ms)).toBe(text);
});

test("writes shares, lengths and numbers of things", () => {
  expect([0, 0.004, 0.336].map(formatShare)).toEqual(["0%", "<1%", "34%"]);
  expect(formatTrackLength(186_800)).toBe("3:07");
  expect(formatPlural(1, "play")).toBe("1 play");
  expect(formatPlural(12_480, "play")).toBe("12,480 plays");
});

test("writes a date relative to now, and years by the calendar", () => {
  const now = new Date("2026-03-01T12:00:00Z").getTime();
  const relative = (date: string) => formatRelative(date, now);
  expect(relative("2026-03-01T11:59:30Z")).toBe("just now");
  expect(relative("2026-02-28T12:00:00Z")).toBe("yesterday");
  expect(relative("2024-12-31T12:00:00Z")).toBe("2 years ago");
});
