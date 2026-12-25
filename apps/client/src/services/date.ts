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

let currentUsedDateFormat: string | undefined = "en-US";

export const DateFormatter = {
  setCurrentUsedDateFormat(format: string) {
    if (format === "default") {
      currentUsedDateFormat = undefined;
    } else {
      currentUsedDateFormat = format;
    }
  },
  fromNumberToHour(hour: number) {
    const d = new Date();
    d.setHours(hour);
    return new Intl.DateTimeFormat(currentUsedDateFormat, {
      hour: "2-digit",
    }).format(d);
  },
  toMonthStringYear(date: Date) {
    return new Intl.DateTimeFormat(currentUsedDateFormat, {
      month: "long",
      year: "numeric",
    }).format(date);
  },
  toHour(date: Date) {
    return new Intl.DateTimeFormat(currentUsedDateFormat, {
      hour: "2-digit",
    }).format(date);
  },
  toYear(date: Date) {
    return new Intl.DateTimeFormat(currentUsedDateFormat, {
      year: "numeric",
    }).format(date);
  },
  toDayMonth(date: Date) {
    return new Intl.DateTimeFormat(currentUsedDateFormat, {
      day: "2-digit",
      month: "2-digit",
    }).format(date);
  },
  toDayMonthYear(date: Date) {
    return new Intl.DateTimeFormat(currentUsedDateFormat, {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    }).format(date);
  },
  toMinuteHourDayMonthYear(date: Date) {
    return new Intl.DateTimeFormat(currentUsedDateFormat, {
      minute: "2-digit",
      hour: "2-digit",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    }).format(date);
  },
  /** "Mar" */
  toShortMonth(date: Date) {
    return new Intl.DateTimeFormat(currentUsedDateFormat, {
      month: "short",
    }).format(date);
  },
  /** "12 March 2024" */
  toLongDate(date: Date) {
    return new Intl.DateTimeFormat(currentUsedDateFormat, {
      day: "numeric",
      month: "long",
      year: "numeric",
    }).format(date);
  },
  /** "Tuesday, 12 March", with the year if it is not the current one. */
  toDayName(date: Date) {
    return new Intl.DateTimeFormat(currentUsedDateFormat, {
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
    return new Intl.DateTimeFormat(currentUsedDateFormat, {
      weekday: style,
    }).format(new Date(2024, 0, weekday));
  },
  /** "18:05" */
  toTime(date: Date) {
    return new Intl.DateTimeFormat(currentUsedDateFormat, {
      hour: "2-digit",
      minute: "2-digit",
    }).format(date);
  },
};
