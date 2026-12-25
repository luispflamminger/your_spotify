import {
  DAY_MS,
  dayKey,
  monthKey,
  monthOf,
  monthStart,
  toDay,
  Zone,
} from "./time";

export type PeriodKind = "month" | "year" | "all";

/** Days, months or years that charts of a period show. */
export interface Bucket {
  key: string;
  /** First and last local day, see time.ts. The last day is exclusive. */
  from: number;
  to: number;
}

export interface Period {
  /** "2024", "2024-07" or "all" */
  id: string;
  kind: PeriodKind;
  /** Local days. `to` is exclusive, and not later than tomorrow. */
  from: number;
  to: number;
  start: Date;
  end: Date;
  /** The period is not over: its numbers are "so far". */
  running: boolean;
  buckets: Bucket[];
}

export const PERIOD_ID = /^(all|\d{4}|\d{4}-(0[1-9]|1[0-2]))$/;

function buildBuckets(kind: PeriodKind, from: number, to: number): Bucket[] {
  const buckets: Bucket[] = [];
  if (kind === "month") {
    for (let day = from; day < to; day += 1) {
      buckets.push({ key: dayKey(day), from: day, to: day + 1 });
    }
    return buckets;
  }
  const step = kind === "year" ? 1 : 12;
  let month = monthOf(from);
  month -= month % step;
  for (; monthStart(month) < to; month += step) {
    buckets.push({
      key: kind === "year" ? monthKey(month) : String(month / 12),
      from: monthStart(month),
      to: monthStart(month + step),
    });
  }
  return buckets;
}

/**
 * @param first time of the user's first play, the start of the period "all"
 */
export function createPeriod(
  id: string,
  zone: Zone,
  first: number,
  now = Date.now(),
): Period {
  const today = Math.floor(zone.toLocal(now) / DAY_MS);
  const [year = 0, month] = id.split("-").map(Number);
  let kind: PeriodKind = "year";
  let from = toDay(year, 1);
  let fullEnd = toDay(year + 1, 1);
  if (id === "all") {
    kind = "all";
    from = Math.floor(zone.toLocal(first) / DAY_MS);
    fullEnd = Infinity;
  } else if (month !== undefined) {
    kind = "month";
    from = toDay(year, month);
    fullEnd = monthStart(monthOf(from) + 1);
  }
  const running = today < fullEnd;
  const to = Math.max(from + 1, Math.min(fullEnd, today + 1));
  return {
    id,
    kind,
    from,
    to,
    start: new Date(zone.startOfDay(from)),
    end: new Date(zone.startOfDay(to)),
    running,
    buckets: buildBuckets(kind, from, to),
  };
}

/** The same number of days, one year or one month earlier. */
export function previousRange(period: Period) {
  if (period.kind === "all") {
    return undefined;
  }
  const month = monthOf(period.from) - (period.kind === "year" ? 12 : 1);
  const from = monthStart(month);
  const days = period.to - period.from;
  const fullEnd = monthStart(month + (period.kind === "year" ? 12 : 1));
  return {
    id: period.kind === "year" ? String(month / 12) : monthKey(month),
    from,
    to: period.running ? Math.min(fullEnd, from + days) : fullEnd,
  };
}
