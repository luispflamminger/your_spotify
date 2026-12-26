import { findDayStart, weekendOf } from "../../tools/dayRhythm";
import { History, Play } from "./history";
import { dayKey, MINUTE_MS, monthOf, weekdayOf, yearOfMonth } from "./time";

const DAY_MINUTES = 24 * 60;
const NIGHT_START_HOUR = 23;
const NIGHT_END_HOUR = 5;
/** With less, the values of a year say nothing. */
const MIN_YEAR_PLAYS = 50;
const MIN_YEAR_DAYS = 20;

export interface Streak {
  /** First day, "2024-02-29". */
  from: string;
  to: string;
  days: number;
}

/** Without plays in other countries, whose clock is another. */
export interface RhythmYear {
  year: number;
  /** Minutes per hour of the week, from Monday 0:00: 168 values. */
  week: number[];
  /** Half of the listening day is over, in minutes after midnight. */
  middle: number;
  nightShare: number;
  weekendShare: number;
}

export interface RhythmReport {
  /** When regular listening began, "2024-02-29". */
  firstDay: string;
  /** Minutes per day from then until today. */
  days: number[];
  years: RhythmYear[];
  /**
   * The hour when the listening day starts. What plays before it belongs to
   * the evening before.
   */
  dayStart: number;
  streaks: { current?: Streak; longest: Streak };
  /**
   * Average minutes per day in each month of the year, from January. Null
   * without a complete month.
   */
  seasons: (number | null)[];
}

/** The start of the listening day, from the plays with a known local time. */
export function dayStartOf(plays: Play[]) {
  const hours = Array<number>(24).fill(0);
  for (const { ms, minute, homeClock } of plays) {
    if (homeClock) {
      hours[Math.floor(minute / 60)]! += ms;
    }
  }
  return findDayStart(hours);
}

export function rhythmReport({
  plays,
  today,
  start,
  zone,
}: History): RhythmReport {
  const days = Array<number>(today - start + 1).fill(0);
  for (const play of plays) {
    // A wrong clock can give a play in the future.
    if (play.day >= start && play.day <= today) {
      days[play.day - start]! += play.ms / MINUTE_MS;
    }
  }
  const byYear = new Map<number, Play[]>();
  for (const play of plays) {
    if (!play.homeClock) {
      continue;
    }
    const year = yearOfMonth(play.month);
    const ofYear = byYear.get(year) ?? [];
    ofYear.push(play);
    byYear.set(year, ofYear);
  }
  const dayStart = dayStartOf(plays);
  const weekend = weekendOf(zone.name);
  return {
    firstDay: dayKey(start),
    days: days.map(Math.round),
    years: [...byYear]
      .filter(
        ([, ofYear]) =>
          ofYear.length >= MIN_YEAR_PLAYS &&
          new Set(ofYear.map((play) => play.day)).size >= MIN_YEAR_DAYS,
      )
      .map(([year, ofYear]) =>
        describeYear(year, ofYear, dayStart * 60, weekend),
      ),
    dayStart,
    streaks: findStreaks(plays, today),
    seasons: describeSeasons(days, start),
  };
}

function describeYear(
  year: number,
  plays: Play[],
  dayStart: number,
  weekendDays: number[],
): RhythmYear {
  const week = Array<number>(7 * 24).fill(0);
  // From the start of the listening day.
  const minutes = Array<number>(DAY_MINUTES).fill(0);
  let total = 0;
  let night = 0;
  let weekend = 0;
  for (const { ms, day, minute } of plays) {
    const hour = Math.floor(minute / 60);
    const weekday = weekdayOf(day);
    total += ms;
    week[weekday * 24 + hour]! += ms;
    minutes[(minute - dayStart + DAY_MINUTES) % DAY_MINUTES]! += ms;
    if (hour >= NIGHT_START_HOUR || hour < NIGHT_END_HOUR) {
      night += ms;
    }
    if (weekendDays.includes(weekday)) {
      weekend += ms;
    }
  }
  let passed = 0;
  const middle = minutes.findIndex((ms) => {
    passed += ms;
    return passed >= total / 2;
  });
  return {
    year,
    week: week.map((ms) => Math.round(ms / MINUTE_MS)),
    middle: (middle + dayStart) % DAY_MINUTES,
    nightShare: night / (total || 1),
    weekendShare: weekend / (total || 1),
  };
}

/** Runs of days with at least one play. */
export function findStreaks(plays: Pick<Play, "day">[], today: number) {
  const streaks: { from: number; to: number }[] = [];
  for (const { day } of plays) {
    const last = streaks.at(-1);
    if (last && day <= last.to + 1) {
      last.to = day;
    } else {
      streaks.push({ from: day, to: day });
    }
  }
  const describe = ({ from, to }: { from: number; to: number }): Streak => ({
    from: dayKey(from),
    to: dayKey(to),
    days: to - from + 1,
  });
  const last = streaks.at(-1)!;
  const longest = streaks.reduce((best, streak) =>
    streak.to - streak.from > best.to - best.from ? streak : best,
  );
  return {
    // Today is not over: a streak that reached yesterday still lives.
    current: last.to >= today - 1 ? describe(last) : undefined,
    longest: describe(longest),
  };
}

function describeSeasons(days: number[], firstDay: number) {
  const minutes = Array<number>(12).fill(0);
  const counts = Array<number>(12).fill(0);
  for (const [index, value] of days.entries()) {
    const month = monthOf(firstDay + index) % 12;
    minutes[month]! += value;
    counts[month]! += 1;
  }
  return minutes.map((sum, month) =>
    // A part of one month is not a season.
    counts[month]! >= 28 ? Math.round((sum / counts[month]!) * 10) / 10 : null,
  );
}
