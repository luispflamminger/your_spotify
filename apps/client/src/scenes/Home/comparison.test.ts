import { expect, test } from "vitest";

import { comparison } from "./ListeningHero";

test("compares with the time before", () => {
  expect(comparison(100, 0, "month")).toBeUndefined();
  expect(comparison(1005, 1000, "month")).toMatch(/^About as much/);
  expect(comparison(107, 100, "month")).toBe(
    "7% more than in the month before",
  );
  expect(comparison(88, 100, "week")).toBe("12% less than in the week before");
  expect(comparison(250, 100, "year")).toBe(
    "2.5 times as much as in the year before",
  );
});
