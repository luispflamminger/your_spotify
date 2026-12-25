import { dateFormat, formatTimeOfDay } from "../../services/locale";

const format = (options: Intl.DateTimeFormatOptions) => (date: Date | number) =>
  dateFormat({ timeZone: "UTC", ...options }).format(date);

const day = format({ day: "numeric", month: "long", year: "numeric" });
const shortDay = format({ day: "numeric", month: "short", year: "numeric" });
const longDay = format({
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
});
const dayInYear = format({ day: "numeric", month: "short" });
const month = format({ month: "short", year: "numeric" });

export const DAY_MS = 24 * 60 * 60 * 1000;

// The server sends local days like "2024-02-29". They are read as UTC, so
// that the time zone of the browser cannot move them.

export const formatDay = (key: string) => day(new Date(key));
export const formatShortDay = (key: string) => shortDay(new Date(key));
export const formatLongDay = (key: string) => longDay(new Date(key));
/** "Mar 2024", also for a key like "2024-03". */
export const formatMonth = (key: string) => month(new Date(key));

/** "3 – 12 May 2024" in the order of the language. */
export function formatDays(from: string, to: string) {
  if (from === to) {
    return formatShortDay(from);
  }
  return from.slice(0, 4) === to.slice(0, 4)
    ? `${dayInYear(new Date(from))} – ${formatShortDay(to)}`
    : `${formatShortDay(from)} – ${formatShortDay(to)}`;
}

export const addDays = (key: string, days: number) =>
  new Date(Date.parse(key) + days * DAY_MS).toISOString().slice(0, 10);

/** "2015-08" and 5 give "2016-01". */
export function addMonths(key: string, months: number) {
  const [year, monthOfYear] = key.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(year, monthOfYear - 1 + months, 1))
    .toISOString()
    .slice(0, 7);
}

/** Minutes after midnight as "17:05" or "5:05 PM". */
export const formatClock = (minutes: number) =>
  formatTimeOfDay(minutes * 60_000, { timeZone: "UTC" });

/** "Monday" for 0 */
export const nameOfWeekday = (
  weekday: number,
  style: "long" | "short" = "long",
) =>
  // 1 January 2024 was a Monday.
  format({ weekday: style })(Date.UTC(2024, 0, 1 + weekday));

/** "January" for 0 */
export const nameOfMonth = (
  index: number,
  style: "long" | "short" | "narrow" = "long",
) => format({ month: style })(Date.UTC(2024, index, 1));
