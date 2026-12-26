import { RecapKind } from "../../services/apis/recap";
import {
  dateFormat,
  formatTimeOfDay,
  numberFormat,
} from "../../services/locale";
import { formatCount } from "../../ui";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY_MS = 24 * HOUR;

/** "2024", "July 2024", "All years" */
export function periodTitle(period: string) {
  if (period === "all") {
    return "All years";
  }
  return period.includes("-") ? formatDay(`${period}-01`, "month") : period;
}

/** "in 2024", "in July 2024", "in all these years" */
export const inPeriod = (period: string) =>
  period === "all" ? "in all these years" : `in ${periodTitle(period)}`;

const DAY_FORMATS = {
  full: { day: "numeric", month: "long", year: "numeric" },
  date: { day: "numeric", month: "long" },
  short: { day: "numeric", month: "short" },
  month: { month: "long", year: "numeric" },
  monthOnly: { month: "long" },
  monthShort: { month: "short" },
  weekday: { weekday: "long" },
} satisfies Record<string, Intl.DateTimeFormatOptions>;

/** A day needs its year only when the recap has several years. */
export const dayStyle = (kind: RecapKind) => (kind === "all" ? "full" : "date");

/** Formats a local day of the server like "2024-07-03". */
export const formatDay = (
  day: string,
  style: keyof typeof DAY_FORMATS = "date",
) =>
  dateFormat({ ...DAY_FORMATS[style], timeZone: "UTC" }).format(
    new Date(`${day}T00:00:00Z`),
  );

/** Formats a time in the time zone of the recap. */
export const formatDate = (
  at: string,
  timeZone: string,
  style: keyof typeof DAY_FORMATS = "date",
) => dateFormat({ ...DAY_FORMATS[style], timeZone }).format(new Date(at));

/** "18:04" */
export const formatTime = (at: string, timeZone: string) =>
  formatTimeOfDay(new Date(at), { timeZone });

/** Label of a bucket: "2024", "July" or "3 July". */
export const formatBucket = (key: string, short = false) =>
  key.length === 4
    ? key
    : key.length === 7
      ? formatDay(`${key}-01`, short ? "monthShort" : "monthOnly")
      : formatDay(key, short ? "short" : "date");

/** "Monday" for 0 */
export const nameOfWeekday = (
  weekday: number,
  style: "long" | "short" = "long",
) =>
  // 1 January 2024 was a Monday.
  dateFormat({ weekday: style, timeZone: "UTC" }).format(
    Date.UTC(2024, 0, 1 + weekday),
  );

/** For the scale of a chart: "17" or "5 PM" */
export const formatShortHour = (hour: number) =>
  dateFormat({ hour: "numeric", timeZone: "UTC" }).format(
    (hour % 24) * 60 * MINUTE,
  );

/** "17:00" or "5:00 PM" */
export const formatHour = (hour: number) =>
  formatTime(new Date((hour % 24) * 60 * MINUTE).toISOString(), "UTC");

/** "from 1 to 3 May 2024", with both years only if they differ. */
export const formatSpan = (from: string, to: string) =>
  `from ${formatDay(from, from.slice(0, 4) === to.slice(0, 4) ? "date" : "full")} to ${formatDay(to, "full")}`;

export const formatMinutes = (ms: number) =>
  formatCount(Math.round(ms / MINUTE));

/** "21 days and 4 hours", "17 hours", "1.5 hours" */
export function formatDuration(ms: number) {
  const days = Math.floor(ms / DAY_MS);
  const exact = (ms % DAY_MS) / HOUR;
  // Half an hour is much if there are only a few.
  const hours =
    ms < 10 * HOUR ? Math.round(exact * 10) / 10 : Math.round(exact);
  const text = (value: number, unit: string) =>
    `${numberFormat({ maximumFractionDigits: 1 }).format(value)} ${unit}${value === 1 ? "" : "s"}`;
  if (days === 0) {
    return hours >= 1
      ? text(hours, "hour")
      : text(Math.round(ms / MINUTE), "minute");
  }
  return hours === 0 || days >= 100
    ? text(days, "day")
    : `${text(days, "day")} and ${text(hours, "hour")}`;
}

/** "a", "a and b", "a, b and c" */
export const joinNames = (names: string[]) =>
  names.length < 2
    ? (names[0] ?? "")
    : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;

export const times = (count: number) =>
  count === 1 ? "once" : count === 2 ? "twice" : `${formatCount(count)} times`;
