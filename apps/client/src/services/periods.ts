import {
  addDays,
  addHours,
  addMonths,
  addYears,
  startOfDay,
  startOfHour,
  startOfMonth,
  startOfYear,
} from "date-fns";

import { DateFormatter } from "./date";
import { Interval } from "./intervals";
import { DateId, Timesplit } from "./types";

const STEPS: Partial<
  Record<
    Timesplit,
    {
      startOf: (date: Date) => Date;
      add: (date: Date, amount: number) => Date;
      short: (date: Date) => string;
      long: (date: Date) => string;
    }
  >
> = {
  [Timesplit.hour]: {
    startOf: startOfHour,
    add: addHours,
    short: (date) => DateFormatter.toHour(date),
    long: (date) =>
      `${DateFormatter.toDayName(date)}, ${DateFormatter.toHour(date)}`,
  },
  [Timesplit.day]: {
    startOf: startOfDay,
    add: addDays,
    short: (date) => DateFormatter.toDayMonth(date),
    long: (date) => DateFormatter.toDayName(date),
  },
  [Timesplit.month]: {
    startOf: startOfMonth,
    add: addMonths,
    short: (date) => DateFormatter.toShortMonth(date),
    long: (date) => DateFormatter.toMonthStringYear(date),
  },
  [Timesplit.year]: {
    startOf: startOfYear,
    add: addYears,
    short: (date) => DateFormatter.toYear(date),
    long: (date) => DateFormatter.toYear(date),
  },
};

const stepOf = (timesplit: Timesplit) =>
  STEPS[timesplit] ?? STEPS[Timesplit.day]!;

/** The server sends only the parts that the time split needs. */
function keyOf({ year, month = 1, day = 1, hour = 0 }: DateId) {
  return `${year}-${month}-${day}-${hour}`;
}

const dateIdOf = (date: Date): Required<DateId> => ({
  year: date.getFullYear(),
  month: date.getMonth() + 1,
  day: date.getDate(),
  hour: date.getHours(),
});

export interface Period<T> {
  /** Unique text for this period. */
  key: string;
  date: Date;
  /** Missing if nothing was played. */
  entry: T | undefined;
}

/**
 * One period for each hour, day, month or year of the interval. The server
 * leaves out the periods without plays, but a chart must show them.
 */
export function fillPeriods<T extends { _id: DateId | null }>(
  entries: T[],
  { start, end, timesplit }: Interval,
): Period<T>[] {
  const byKey = new Map(
    entries.flatMap((entry) =>
      entry._id ? [[keyOf(entry._id), entry] as const] : [],
    ),
  );
  const { startOf, add } = stepOf(timesplit);
  const first = startOf(start);
  const periods = new Map<string, Period<T>>();
  for (let index = 0; add(first, index) <= end; index += 1) {
    const date = add(first, index);
    // The same hour comes twice when the clocks are set back.
    const key = keyOf(dateIdOf(date));
    periods.set(key, { key, date, entry: byKey.get(key) });
  }
  return [...periods.values()];
}

/** For an axis: "18", "24/12", "Dec" or "2026". */
export const formatPeriodShort = (date: Date, timesplit: Timesplit) =>
  stepOf(timesplit).short(date);

/** For a tooltip: "Thursday, 24 December" */
export const formatPeriod = (date: Date, timesplit: Timesplit) =>
  stepOf(timesplit).long(date);

/** Keeps about six labels, so that they fit on a phone. */
export const isLabelled = (index: number, count: number) =>
  index % Math.ceil(count / 6) === 0;

/** The time range of the same length that ends where this one starts. */
export function getPreviousInterval(start: Date, end: Date) {
  const length = end.getTime() - start.getTime();
  return { start: new Date(start.getTime() - length), end: start };
}
