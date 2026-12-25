import {
  startOfDay,
  startOfMonth,
  startOfWeek,
  startOfYear,
  subDays,
} from "date-fns";

import { getAppropriateTimesplitFromRange } from "./date";
import { getWeekOptions } from "./locale";
import { Timesplit } from "./types";

/** Before the fields of the time range in the address of a shared page. */
export const GLOBAL_INTERVAL_PREFIX = "g";

const now = new Date();
const startOfToday = startOfDay(now);
const startOfThisMonth = startOfMonth(now);
const startOfThisYear = startOfYear(now);

export interface Interval {
  timesplit: Timesplit;
  start: Date;
  end: Date;
}

export interface PresetIntervalDetail {
  type: "preset";
  name: string;
  unit: string;
  interval: Interval;
}

export interface CustomIntervalDetail {
  type: "custom";
  name: "custom";
  interval: Interval;
}

export interface UserBasedIntervalDetails {
  type: "userbased";
  name: string;
  interval: (user: { firstListenedAt: string } | null) => Interval;
}

export type IntervalDetail =
  | PresetIntervalDetail
  | CustomIntervalDetail
  | UserBasedIntervalDetails;

export type RawIntervalDetail = {
  type: IntervalDetail["type"];
  name: string;
  interval: Interval;
  unit: string;
};

let thisWeek: Interval | undefined;

export const presetIntervals = [
  {
    type: "preset",
    name: "Today",
    unit: "day",
    interval: { timesplit: Timesplit.hour, start: startOfToday, end: now },
  },
  {
    type: "preset",
    name: "This week",
    unit: "week",
    // The first day of the week is only known when the user is loaded. From
    // then on, it stays the same object, as for the other ranges.
    get interval() {
      thisWeek ??= {
        timesplit: Timesplit.day,
        start: startOfWeek(now, getWeekOptions()),
        end: now,
      };
      return thisWeek;
    },
  },
  {
    type: "preset",
    name: "This month",
    unit: "month",
    interval: { timesplit: Timesplit.day, start: startOfThisMonth, end: now },
  },
  {
    type: "preset",
    name: "This year",
    unit: "year",
    interval: { timesplit: Timesplit.month, start: startOfThisYear, end: now },
  },
] as const satisfies PresetIntervalDetail[];

/** This month: today is often still empty. */
export const defaultInterval = presetIntervals[2];

export const userBasedIntervals: UserBasedIntervalDetails[] = [
  {
    type: "userbased",
    name: "All",
    interval: (user) => {
      const start = user
        ? subDays(new Date(user.firstListenedAt), 1)
        : new Date(2010, 0);
      return {
        timesplit: getAppropriateTimesplitFromRange(start, now),
        start,
        end: now,
      };
    },
  },
];

export const allIntervals = [...presetIntervals, ...userBasedIntervals];

export function getPresetIndexFromIntervalDetail(
  details: PresetIntervalDetail,
) {
  return presetIntervals.findIndex((v) => v.name === details.name);
}

export function getUserBasedIndexFromIntervalDetail(
  details: UserBasedIntervalDetails,
) {
  return userBasedIntervals.findIndex((v) => v.name === details.name);
}

export function getAllIndexFromIntervalDetail(details: IntervalDetail) {
  return allIntervals.findIndex(
    (v) => v.type === details.type && v.name === details.name,
  );
}

export function optimisticGetIntervalDetailFromName(name: string) {
  return allIntervals.find((inter) => inter.name === name);
}

export function getRawIntervalDetail(
  detail: IntervalDetail,
  user: { firstListenedAt: string } | undefined,
): RawIntervalDetail {
  if (detail.type === "preset") {
    return {
      name: detail.name,
      type: "preset",
      interval: detail.interval,
      unit: detail.unit,
    };
  }
  if (detail.type === "userbased") {
    return {
      name: detail.name,
      type: "userbased",
      interval: detail.interval(user ?? null),
      unit: "period",
    };
  }
  return {
    name: detail.name,
    type: "custom",
    interval: detail.interval,
    unit: "period",
  };
}

export function detailIntervalToQuery(
  interval: IntervalDetail,
  prefix: string,
) {
  if (interval.type === "custom") {
    return {
      [`${prefix}type`]: "custom",
      [`${prefix}start`]: interval.interval.start.toString(),
      [`${prefix}end`]: interval.interval.end.toString(),
    };
  }
  return { [`${prefix}name`]: interval.name };
}

export function queryToIntervalDetail(
  urlSearchParams: URLSearchParams,
  prefix: string,
): IntervalDetail {
  let toReturn: IntervalDetail | undefined;
  const [type, start, end, name] = [
    urlSearchParams.get(`${prefix}type`),
    urlSearchParams.get(`${prefix}start`),
    urlSearchParams.get(`${prefix}end`),
    urlSearchParams.get(`${prefix}name`),
  ];
  try {
    if (type === "custom" && start && end) {
      const dateStart = new Date(start);
      const dateEnd = new Date(end);
      const timesplit = getAppropriateTimesplitFromRange(dateStart, dateEnd);
      return {
        type: "custom",
        name: "custom",
        interval: { start: dateStart, end: dateEnd, timesplit },
      };
    }
    if (name) {
      toReturn = optimisticGetIntervalDetailFromName(decodeURIComponent(name));
    }
  } catch {
    // Do nothing
  }
  return toReturn ?? defaultInterval;
}
