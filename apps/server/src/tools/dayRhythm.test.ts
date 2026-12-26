import { expect, test } from "vitest";

import { findDayStart, isDaytimePerson, weekendOf } from "./dayRhythm";
import { findHomeCountry } from "./homeCountry";

/** Music in these hours, the same amount in each. */
const hoursOf = (...active: number[]) =>
  Array.from({ length: 24 }, (_, hour) => (active.includes(hour) ? 10 : 0));

const range = (from: number, to: number) =>
  Array.from({ length: to - from }, (_, index) => (from + index) % 24);

test("the day of most people starts at five", () => {
  expect(findDayStart(hoursOf(8, 17))).toBe(5);
  expect(findDayStart(hoursOf(...range(9, 26)))).toBe(5);
  // Without any music, and with music around the clock.
  expect(findDayStart(hoursOf())).toBe(5);
  expect(findDayStart(hoursOf(...range(0, 24)))).toBe(5);
});

test("the day of a night worker starts in the afternoon", () => {
  const start = findDayStart(hoursOf(...range(20, 35)));
  expect(start).toBeGreaterThan(11);
  expect(start).toBeLessThan(20);
  expect(isDaytimePerson(start)).toBe(false);
  expect(isDaytimePerson(5)).toBe(true);
});

test("the weekend is not Saturday and Sunday everywhere", () => {
  expect(weekendOf("America/Chicago")).toEqual([5, 6]);
  expect(weekendOf("Africa/Cairo")).toEqual([4, 5]);
});

test("home is a country with a large part of the plays", () => {
  const plays = (...countries: (string | undefined)[]) =>
    countries.map((country) => ({ country }));
  expect(findHomeCountry(plays("SE", "SE", "NO"))).toBe("SE");
  expect(findHomeCountry(plays("SE", undefined, undefined))).toBe("SE");
  expect(findHomeCountry(plays(undefined))).toBeUndefined();
  // Always somewhere else.
  expect(findHomeCountry(plays("SE", "NO", "DK", "FI", "IS"))).toBeUndefined();
});
