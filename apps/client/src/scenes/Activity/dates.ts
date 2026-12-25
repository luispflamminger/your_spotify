const DAY_MS = 24 * 60 * 60 * 1000;

const time = new Intl.DateTimeFormat("en", {
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});
const weekday = new Intl.DateTimeFormat("en", {
  weekday: "long",
  day: "numeric",
  month: "long",
});
const withYear = new Intl.DateTimeFormat("en", {
  day: "numeric",
  month: "long",
  year: "numeric",
});

/** "18:05" */
export const formatTime = (date: string) => time.format(new Date(date));

/** "Today", "Yesterday", "Monday, March 3" or "March 3, 2024" */
export function formatDay(date: string, now = new Date()) {
  const day = new Date(date);
  if (day.toDateString() === now.toDateString()) {
    return "Today";
  }
  if (day.toDateString() === new Date(now.getTime() - DAY_MS).toDateString()) {
    return "Yesterday";
  }
  return day.getFullYear() === now.getFullYear()
    ? weekday.format(day)
    : withYear.format(day);
}
