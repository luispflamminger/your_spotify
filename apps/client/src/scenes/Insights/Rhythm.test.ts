import { expect, test } from "vitest";

import { describeHour } from "./Rhythm";

test.each([
  [0, "no music"],
  [2, "2 min, far below your average hour"],
  [30, "30 min, 0.5 times your average hour"],
  [61, "1 h 1 min, like your average hour"],
  [150, "2 h 30 min, 2.5 times your average hour"],
  [720, "12 h, 12 times your average hour"],
])("%i minutes in one hour of the week: %s", (minutes, text) => {
  expect(describeHour(minutes, 60)).toBe(text);
});
