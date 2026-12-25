import { expect, test } from "vitest";

import { fillPeriods, getPreviousInterval } from "./periods";
import { Timesplit } from "./types";

test("fills the days without plays", () => {
  const periods = fillPeriods(
    [{ _id: { year: 2026, month: 2, day: 28 }, count: 4 }],
    {
      start: new Date(2026, 1, 27),
      end: new Date(2026, 2, 1),
      timesplit: Timesplit.day,
    },
  );

  expect(periods.map((period) => period.entry?.count)).toEqual([
    undefined,
    4,
    undefined,
  ]);
});

test("shows each hour once when the clocks are set back", () => {
  const periods = fillPeriods([], {
    start: new Date(2026, 9, 25),
    end: new Date(2026, 9, 25, 23),
    timesplit: Timesplit.hour,
  });

  expect(periods).toHaveLength(24);
  expect(new Set(periods.map((period) => period.key)).size).toBe(24);
});

test("compares with a range of the same length", () => {
  const start = new Date("2026-03-08T00:00:00Z");
  expect(getPreviousInterval(start, new Date("2026-03-15T00:00:00Z"))).toEqual({
    start: new Date("2026-03-01T00:00:00Z"),
    end: start,
  });
});
