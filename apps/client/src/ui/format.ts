import { dateFormat, numberFormat } from "../services/locale";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

// These are words of a sentence, so they stay English.
const relative = new Intl.RelativeTimeFormat("en", { numeric: "auto" });

/** "12,480" */
export const formatCount = (value: number) =>
  numberFormat({ maximumFractionDigits: 0 }).format(value);

/** "1.4" or "1,4" */
export const formatDecimal = (value: number) =>
  numberFormat({ minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(
    value,
  );

/** "1 play", "12,480 plays" */
export const formatPlural = (
  value: number,
  singular: string,
  plural = `${singular}s`,
) => `${formatCount(value)} ${value === 1 ? singular : plural}`;

/** "34%", and "<1%" for a small share that is not zero. */
export function formatShare(share: number) {
  const percent = numberFormat({ style: "percent", maximumFractionDigits: 0 });
  return share > 0 && share < 0.01
    ? `<${percent.format(0.01)}`
    : percent.format(share);
}

/** Listening time: "42 min", "3 h 5 min", "1,204 h". */
export function formatListening(ms: number) {
  // Rounded first, so that 59.6 minutes do not become "60 min".
  const total = Math.round(ms / MINUTE);
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  if (hours === 0) {
    return `${formatCount(minutes)} min`;
  }
  return hours >= 10 || minutes === 0
    ? `${formatCount(Math.round(ms / HOUR))} h`
    : `${formatCount(hours)} h ${formatCount(minutes)} min`;
}

/** Length of a track: "3:07". */
export function formatTrackLength(ms: number) {
  const seconds = Math.round(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/** "Mar 2021" */
export const formatMonth = (date: Date | string) =>
  dateFormat({ month: "short", year: "numeric" }).format(new Date(date));

/** "just now", "5 minutes ago", "yesterday", "in 3 weeks" */
export function formatRelative(date: Date | string, now = Date.now()) {
  const diff = new Date(date).getTime() - now;
  const size = Math.abs(diff);
  if (size < MINUTE) {
    return "just now";
  }
  if (size >= 365 * DAY) {
    // By the calendar: "last year" is not the same as a year ago.
    const years = new Date(date).getFullYear() - new Date(now).getFullYear();
    return relative.format(years, "year");
  }
  const [unit, length] =
    size < HOUR
      ? (["minute", MINUTE] as const)
      : size < DAY
        ? (["hour", HOUR] as const)
        : size < 7 * DAY
          ? (["day", DAY] as const)
          : size < 30 * DAY
            ? (["week", 7 * DAY] as const)
            : (["month", 30.44 * DAY] as const);
  return relative.format(Math.round(diff / length), unit);
}

/** A guess, so it is rounded: "about 20 min left". */
export function formatTimeLeft(seconds: number) {
  const minutes = seconds / 60;
  if (minutes < 1) {
    return "less than a minute left";
  }
  if (minutes >= 90) {
    return `about ${Math.round(minutes / 60)} h left`;
  }
  const rounded =
    minutes < 10 ? Math.round(minutes) : Math.round(minutes / 5) * 5;
  return `about ${rounded} min left`;
}
