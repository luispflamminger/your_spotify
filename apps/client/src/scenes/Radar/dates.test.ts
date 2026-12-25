import { afterEach, expect, test } from "vitest";

import { Release } from "../../services/apis/radar";
import { formatDistance, setLocale } from "../../services/locale";
import { formatDay, formatTime, groupByWeek } from "./dates";

afterEach(() => setLocale("en-US"));

test.each([
  ["en-US", "Oct 24", "Jan 3, 2027", "8:00 PM"],
  ["en-GB", "24 Oct", "3 Jan 2027", "20:00"],
])("dates and times in %s", (language, day, nextYear, time) => {
  setLocale(language);
  expect(formatDay("2026-10-24", "2026-05-01")).toBe(day);
  expect(formatDay("2027-01-03", "2026-05-01")).toBe(nextYear);
  expect(formatTime("20:00").replace(/\s/g, " ")).toBe(time);
});

test("distances are in the unit of the place", () => {
  expect(formatDistance(50, "DE")).toBe("50 km");
  expect(formatDistance(50)).toBe("50 km");
  expect(formatDistance(50, "US")).toBe("31 mi");
});

// 20 December 2026 is a Sunday, the last or the first day of a week.
test.each([
  ["en-GB", ["Last week"]],
  ["en-US", ["This week"]],
])("the week begins on the day that is usual in %s", (language, titles) => {
  setLocale(language);
  const release = { id: "1", announced: false, releaseDate: "2026-12-20" };
  const groups = groupByWeek([release as Release], "2026-12-23");
  expect(groups.map(({ title }) => title)).toEqual(titles);
});
