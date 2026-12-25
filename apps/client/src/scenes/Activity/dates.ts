import { DateFormatter } from "../../services/date";

const DAY_MS = 24 * 60 * 60 * 1000;

/** "Today", "Yesterday", or the date in the language of the user */
export function formatDay(date: string, now = new Date()) {
  const day = new Date(date);
  if (day.toDateString() === now.toDateString()) {
    return "Today";
  }
  if (day.toDateString() === new Date(now.getTime() - DAY_MS).toDateString()) {
    return "Yesterday";
  }
  return DateFormatter.toDayName(day);
}
