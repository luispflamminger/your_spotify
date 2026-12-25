import { pad } from "../../tools/date";

const DAY_MS = 24 * 60 * 60 * 1000;

const formatters = new Map<string, Intl.DateTimeFormat>();
function getFormatter(timeZone: string) {
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
    formatters.set(timeZone, formatter);
  }
  return formatter;
}

export function isTimeZone(text: string) {
  try {
    getFormatter(text);
    return true;
  } catch {
    return false;
  }
}

/** What a calendar and a clock show in a time zone. */
export function toLocal(date: Date, timeZone: string) {
  const parts = Object.fromEntries(
    getFormatter(timeZone)
      .formatToParts(date)
      .map(({ type, value }) => [type, value]),
  );
  return {
    day: `${parts.year}-${parts.month}-${parts.day}`,
    time: `${parts.hour}:${parts.minute}`,
  };
}

/** The moment at which the clocks of a time zone show this day and time. */
export function toInstant(day: string, time: string, timeZone: string) {
  const asUtc = Date.parse(`${day}T${time}:00Z`);
  const offsetAt = (instant: number) => {
    const local = toLocal(new Date(instant), timeZone);
    return Date.parse(`${local.day}T${local.time}:00Z`) - instant;
  };
  // The offset can change between the two moments, on the day of a change
  // between summer and winter time.
  const first = asUtc - offsetAt(asUtc);
  return new Date(asUtc - offsetAt(first));
}

/** Days as "2027-03-20" sort and compare like dates. */
export const toDay = (date: Date) => date.toISOString().slice(0, 10);

export const addDays = (day: string, days: number) =>
  toDay(new Date(Date.parse(day) + days * DAY_MS));

export const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);

/** Minutes between two times of one day. */
export function minutesBetween(a: string, b: string) {
  const minutes = (time: string) =>
    Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
  return Math.abs(minutes(a) - minutes(b));
}

/** "8:05" and "20:00:00" as "08:05" and "20:00". */
export function toTime(text: string | null | undefined) {
  const match = text?.match(/^(\d{1,2}):(\d{2})/);
  return match ? `${pad(Number(match[1]))}:${match[2]}` : undefined;
}

const dayFormat = new Intl.DateTimeFormat("en-GB", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

/** For example "Saturday 20 March 2027". */
export const formatDay = (day: string) =>
  dayFormat.format(new Date(day)).replace(",", "");
