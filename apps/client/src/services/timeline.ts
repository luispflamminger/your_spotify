import { BarDatum } from "../ui/charts";
import { formatListening, formatPlural } from "../ui/format";
import { Metric, PlaySums } from "./apis/api";
import { DateFormatter } from "./date";

const MONTHS_PER_YEAR = 12;
const MONTHS_PER_QUARTER = 3;
/** More bars than this are too thin on a phone. */
const MAX_BARS = 48;
/** So many labels fit on a phone. */
const MAX_LABELS = 6;

type Month = PlaySums & { _id: { year: number; month: number } };

/** Counts months, so that they are easy to compare and to step through. */
const monthIndex = (year: number, month: number) =>
  year * MONTHS_PER_YEAR + month - 1;

const yearOf = (index: number) => Math.floor(index / MONTHS_PER_YEAR);

/** "3 plays, 12 min" */
export const formatPlays = ({ count, duration_ms }: PlaySums) =>
  `${formatPlural(count, "play")}, ${formatListening(duration_ms)}`;

/**
 * One bar per month from the first play until now, also for months without a
 * play. After four years, one bar per quarter. The best one is highlighted.
 */
export function buildTimeline(
  months: Month[],
  metric: Metric,
  now = new Date(),
): BarDatum[] {
  if (months.length === 0) {
    return [];
  }
  const sums = new Map(
    months.map((month) => [monthIndex(month._id.year, month._id.month), month]),
  );
  const last = monthIndex(now.getFullYear(), now.getMonth() + 1);
  // At least a year, because two or three bars say nothing.
  let first = Math.min(...sums.keys(), last - MONTHS_PER_YEAR + 1);
  const step = last - first + 1 > MAX_BARS ? MONTHS_PER_QUARTER : 1;
  first -= first % step;

  const periods = [];
  for (let start = first; start <= last; start += step) {
    const parts = Array.from({ length: step }, (_, index) =>
      sums.get(start + index),
    );
    periods.push({
      start,
      count: parts.reduce((sum, part) => sum + (part?.count ?? 0), 0),
      duration_ms: parts.reduce(
        (sum, part) => sum + (part?.duration_ms ?? 0),
        0,
      ),
    });
  }

  const value = (sum: PlaySums) =>
    metric === "duration" ? sum.duration_ms : sum.count;
  const best = Math.max(...periods.map(value));
  const years = yearOf(last) - yearOf(first) + 1;
  const showYears = years > 2;
  const labelEvery = showYears
    ? Math.ceil(years / MAX_LABELS)
    : Math.ceil(periods.length / MAX_LABELS);

  return periods.map((period, index) => {
    const year = yearOf(period.start);
    const month = period.start % MONTHS_PER_YEAR;
    const date = new Date(year, month);
    const label = showYears
      ? month === 0 && (year - yearOf(first)) % labelEvery === 0
        ? String(year)
        : ""
      : index % labelEvery === 0
        ? DateFormatter.toShortMonth(date)
        : "";
    const name =
      step === 1
        ? DateFormatter.toMonthStringYear(date)
        : `${DateFormatter.toShortMonth(date)} to ${DateFormatter.toShortMonth(new Date(year, month + step - 1))} ${year}`;
    return {
      key: String(period.start),
      label,
      value: value(period),
      highlighted: value(period) === best,
      title: `${name}: ${formatPlays(period)}`,
    };
  });
}

/** The month with the most listening, and its share of everything. */
export function bestMonth(months: Month[], metric: Metric) {
  const value = (sum: PlaySums) =>
    metric === "duration" ? sum.duration_ms : sum.count;
  const total = months.reduce((sum, month) => sum + value(month), 0);
  const best = months.reduce<Month | undefined>(
    (current, month) =>
      !current || value(month) > value(current) ? month : current,
    undefined,
  );
  return best && total > 0
    ? {
        date: new Date(best._id.year, best._id.month - 1),
        share: value(best) / total,
      }
    : undefined;
}
