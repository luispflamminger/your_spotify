import { expect, test } from "vitest";

import { History } from "../../services/apis/api";
import { groupByDay, nextCursor } from "./days";

const play = (id: string, playedAt: string) =>
  ({
    id,
    day: playedAt.slice(0, 10),
    played_at: playedAt,
  }) as unknown as History["plays"][number];

const EVENING = "2026-12-24T20:00:00.000Z";
const MORNING = "2026-12-23T08:00:00.000Z";

test("puts the plays of one day together, also from two pages", () => {
  const total = { _id: "2026-12-24", count: 2, duration_ms: 400_000 };
  const days = groupByDay([
    { plays: [play("a", EVENING)], days: [total] },
    { plays: [play("b", EVENING), play("c", MORNING)], days: [total] },
  ] as History[]);

  expect(days.map((day) => [day.id, day.plays.length])).toEqual([
    ["2026-12-24", 2],
    ["2026-12-23", 1],
  ]);
  expect(days[0]!.total).toEqual(total);
});

test("continues after the last play, and skips those of the same time", () => {
  const end = new Date("2026-12-25T00:00:00Z");
  expect(nextCursor([], end)).toEqual({ end, offset: 0 });
  expect(
    nextCursor(
      [play("a", EVENING), play("b", MORNING), play("c", MORNING)],
      end,
    ),
  ).toEqual({ end: new Date("2026-12-23T08:00:00.001Z"), offset: 2 });
});
