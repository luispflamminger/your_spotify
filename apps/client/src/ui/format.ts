const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const wholeNumber = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 0,
});
const month = new Intl.DateTimeFormat("en", {
  month: "short",
  year: "numeric",
});
const relative = new Intl.RelativeTimeFormat("en", { numeric: "auto" });

/** "12,480" */
export const formatCount = (value: number) => wholeNumber.format(value);

/** "1 play", "12,480 plays" */
export const formatPlural = (
  value: number,
  singular: string,
  plural = `${singular}s`,
) => `${formatCount(value)} ${value === 1 ? singular : plural}`;

/** "34%", and "<1%" for a small share that is not zero. */
export const formatShare = (share: number) =>
  share > 0 && share < 0.01 ? "<1%" : `${Math.round(share * 100)}%`;

/** Listening time: "42 min", "3 h 5 min", "1,204 h". */
export function formatListening(ms: number) {
  if (ms < HOUR) {
    return `${Math.round(ms / MINUTE)} min`;
  }
  const hours = Math.floor(ms / HOUR);
  const minutes = Math.round((ms % HOUR) / MINUTE);
  return hours >= 10 || minutes === 0
    ? `${formatCount(Math.round(ms / HOUR))} h`
    : `${hours} h ${minutes} min`;
}

/** Length of a track: "3:07". */
export function formatTrackLength(ms: number) {
  const seconds = Math.round(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/** "Mar 2021" */
export const formatMonth = (date: Date | string) =>
  month.format(new Date(date));

/** "just now", "5 minutes ago", "yesterday", "in 3 weeks" */
export function formatRelative(date: Date | string, now = Date.now()) {
  const diff = new Date(date).getTime() - now;
  const size = Math.abs(diff);
  if (size < MINUTE) {
    return "just now";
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
            : size < 365 * DAY
              ? (["month", 30.44 * DAY] as const)
              : (["year", 365.25 * DAY] as const);
  return relative.format(Math.round(diff / length), unit);
}
