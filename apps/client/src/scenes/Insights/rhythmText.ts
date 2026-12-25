import { formatListening } from "../../ui/format";
import { nameOfMonth } from "./dates";

const DAY_MINUTES = 24 * 60;
/**
 * With less music, one evening decides which hour of the week is the
 * strongest. The hour of the day needs less.
 */
const MIN_WEEK_MINUTES = 100 * 60;
/** Fewer months do not show what the seasons do. */
const MIN_MONTHS = 6;
/** Months that are more alike are the same. */
const MIN_DIFFERENCE = 0.2;

/** How much stronger than the others an hour must be to say so. */
const MIN_PEAK = 1.25;
/** The same for one day of the week, where chance does more. */
const MIN_PEAK_DAY = 1.5;
/** Hours with less of the time are exceptions. */
const MIN_ACTIVE_SHARE = 0.01;

const indexOfMax = (values: number[]) => values.indexOf(Math.max(...values));

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

/**
 * The strongest hour, with its weekday if this day differs from the others.
 * Undefined if the music plays all day long and no hour stands out.
 *
 * @param week minutes per hour of the week, from Monday 0:00
 */
export function findPeak(week: number[]) {
  const total = sum(week);
  const strongest = indexOfMax(week);
  const [weekday, hourOfWeek] = [Math.floor(strongest / 24), strongest % 24];
  const sameHour = week.filter((_, index) => index % 24 === hourOfWeek);
  const otherDays = (sum(sameHour) - week[strongest]!) / 6;
  if (
    total >= MIN_WEEK_MINUTES &&
    week[strongest]! >= otherDays * MIN_PEAK_DAY
  ) {
    return { weekday, hour: hourOfWeek };
  }
  const hours = Array.from({ length: 24 }, (_, hour) =>
    sum(week.filter((_minutes, index) => index % 24 === hour)),
  );
  const active = hours.filter((minutes) => minutes >= total * MIN_ACTIVE_SHARE);
  const hour = indexOfMax(hours);
  return hours[hour]! >= (sum(active) / active.length) * MIN_PEAK ||
    active.length <= 2
    ? { hour }
    : undefined;
}

/** How far a time of the day moved, in minutes. 23:50 to 0:10 are 20. */
export const getShift = (from: number, to: number) =>
  ((to - from + 1.5 * DAY_MINUTES) % DAY_MINUTES) - DAY_MINUTES / 2;

/**
 * Which month has the most and the least music, if that says something.
 *
 * @param seasons minutes per day from January, null if a month is not known
 */
export function describeSeasons(seasons: (number | null)[]) {
  const known = seasons.flatMap((value, month) =>
    value === null ? [] : [{ value, month }],
  );
  if (known.length < MIN_MONTHS) {
    return undefined;
  }
  known.sort((a, b) => b.value - a.value);
  const [most, least] = [known[0]!, known.at(-1)!];
  if (least.value > most.value * (1 - MIN_DIFFERENCE)) {
    return "All months have about the same amount of music.";
  }
  const describe = ({ value }: typeof most) =>
    formatListening(value * 30 * 60_000);
  return `${nameOfMonth(most.month)} has the most music, with about ${describe(most)}. ${nameOfMonth(least.month)} has the least, with ${describe(least)}.`;
}
