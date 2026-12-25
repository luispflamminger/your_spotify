import { dateFormat, formatTimeOfDay, setLocale } from "./locale";
import { Timesplit } from "./types";

export function getAppropriateTimesplitFromRange(start: Date, end: Date) {
  const diff = end.getTime() - start.getTime();
  const days = diff / (1000 * 60 * 60 * 24);
  if (days <= 2) {
    return Timesplit.hour;
  }
  if (days <= 60) {
    return Timesplit.day;
  }
  if (days <= 800) {
    return Timesplit.month;
  }
  return Timesplit.year;
}

export const DateFormatter = {
  /** @param format the setting of the user, "default" for the browser */
  setCurrentUsedDateFormat: setLocale,
  /** For the scale of a chart: "17" or "5 PM" */
  fromNumberToHour(hour: number) {
    return dateFormat({ hour: "numeric", timeZone: "UTC" }).format(
      hour * 3_600_000,
    );
  },
  /** For a sentence: "17:00" or "5:00 PM" */
  fromNumberToTime(hour: number) {
    return formatTimeOfDay(hour * 3_600_000, { timeZone: "UTC" });
  },
  toMonthStringYear(date: Date) {
    return dateFormat({ month: "long", year: "numeric" }).format(date);
  },
  toHour(date: Date) {
    return dateFormat({ hour: "numeric" }).format(date);
  },
  toYear(date: Date) {
    return dateFormat({ year: "numeric" }).format(date);
  },
  toDayMonth(date: Date) {
    return dateFormat({ day: "2-digit", month: "2-digit" }).format(date);
  },
  toDayMonthYear(date: Date) {
    return dateFormat({
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    }).format(date);
  },
  toMinuteHourDayMonthYear(date: Date) {
    return dateFormat({
      minute: "2-digit",
      hour: "2-digit",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    }).format(date);
  },
  /** "Mar" */
  toShortMonth(date: Date) {
    return dateFormat({ month: "short" }).format(date);
  },
  /** "12 March 2024" */
  toLongDate(date: Date) {
    return dateFormat({
      day: "numeric",
      month: "long",
      year: "numeric",
    }).format(date);
  },
  /** "Tuesday, 12 March", with the year if it is not the current one. */
  toDayName(date: Date) {
    return dateFormat({
      weekday: "long",
      day: "numeric",
      month: "long",
      year:
        date.getFullYear() === new Date().getFullYear() ? undefined : "numeric",
    }).format(date);
  },
  /** "Tuesday" for 2, with 1 for Monday. */
  fromNumberToWeekday(weekday: number, style: "long" | "short" = "long") {
    // 1 January 2024 was a Monday.
    return dateFormat({ weekday: style }).format(new Date(2024, 0, weekday));
  },
  /** "18:05" */
  toTime(date: Date) {
    return formatTimeOfDay(date);
  },
};
