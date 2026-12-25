import { Release } from "../../services/apis/radar";

const DAY = 24 * 60 * 60 * 1000;

/**
 * Radar dates are calendar days without a time zone (2026-10-24). They are
 * read and written in UTC, so that they never move to the day before.
 */
const parse = (day: string) => new Date(`${day}T00:00:00Z`);

const formatter = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-GB", { ...options, timeZone: "UTC" });

const weekday = formatter({ weekday: "short" });
const dayMonth = formatter({ day: "numeric", month: "short" });
const dayMonthYear = formatter({
  day: "numeric",
  month: "short",
  year: "numeric",
});
const monthName = formatter({ month: "long" });
const monthYear = formatter({ month: "long", year: "numeric" });

/** The day at the user's clock. */
export function getToday(now = new Date()) {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export const getWeekday = (day: string) => weekday.format(parse(day));
export const getDayOfMonth = (day: string) => parse(day).getUTCDate();

/** "October", and "January 2027" for another year. */
export const formatMonth = (day: string, today = getToday()) =>
  (day.slice(0, 4) === today.slice(0, 4) ? monthName : monthYear).format(
    parse(day),
  );

/** "24 Oct" */
export const formatDayOfYear = (day: string) => dayMonth.format(parse(day));

/** "24 Oct", and "3 Jan 2027" for another year. */
export const formatDay = (day: string, today = getToday()) =>
  (day.slice(0, 4) === today.slice(0, 4) ? dayMonth : dayMonthYear).format(
    parse(day),
  );

const daysUntil = (day: string, today: string) =>
  Math.round((parse(day).getTime() - parse(today).getTime()) / DAY);

/** "today", "tomorrow", "in 12 days", "in 3 months" */
export function formatCountdown(day: string, today = getToday()) {
  const days = daysUntil(day, today);
  if (days <= 0) {
    return "today";
  }
  if (days === 1) {
    return "tomorrow";
  }
  if (days < 60) {
    return `in ${days} days`;
  }
  return `in ${Math.round(days / 30.4)} months`;
}

const getMonday = (day: string) => {
  const date = parse(day);
  const sinceMonday = (date.getUTCDay() + 6) % 7;
  return new Date(date.getTime() - sinceMonday * DAY)
    .toISOString()
    .slice(0, 10);
};

export interface ReleaseGroup {
  key: string;
  title: string;
  releases: Release[];
}

/** Future releases first, then one group for each week, the newest first. */
export function groupByWeek(releases: Release[], today = getToday()) {
  const thisWeek = getMonday(today);
  const titleOf = (monday: string) => {
    const weeks = -daysUntil(monday, thisWeek) / 7;
    if (weeks === 0) {
      return "This week";
    }
    return weeks === 1 ? "Last week" : `Week of ${formatDay(monday, today)}`;
  };
  const groups = new Map<string, ReleaseGroup>();
  for (const release of releases) {
    const key = release.announced
      ? "announced"
      : getMonday(release.releaseDate);
    const group = groups.get(key) ?? {
      key,
      title: release.announced ? "Coming up" : titleOf(key),
      releases: [],
    };
    group.releases.push(release);
    groups.set(key, group);
  }
  const announced = groups.get("announced");
  groups.delete("announced");
  announced?.releases.sort((a, b) =>
    a.releaseDate.localeCompare(b.releaseDate),
  );
  return [
    ...(announced ? [announced] : []),
    ...[...groups.values()].sort((a, b) => b.key.localeCompare(a.key)),
  ];
}
