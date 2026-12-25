import { Play } from "./history";
import { Amount } from "./types";

/** The user's setting that decides whether plays or time make a ranking. */
export type Metric = "number" | "duration";

export interface Tally extends Amount {
  key: string;
  /** Different days with a play. */
  days: number;
}

/** Adds up plays by song, artist or anything else. Plays must be sorted. */
export function tally(plays: Play[], keyOf: (play: Play) => string) {
  const entries = new Map<string, Tally & { lastDay: number }>();
  for (const play of plays) {
    const key = keyOf(play);
    let entry = entries.get(key);
    if (!entry) {
      entry = { key, plays: 0, ms: 0, days: 0, lastDay: -1 };
      entries.set(key, entry);
    }
    entry.plays += 1;
    entry.ms += play.ms;
    if (entry.lastDay !== play.day) {
      entry.days += 1;
      entry.lastDay = play.day;
    }
  }
  return entries;
}

export const amountOf = (amount: Amount, metric: Metric) =>
  metric === "number" ? amount.plays : amount.ms;

/**
 * Best first. Entries with the same amount share a rank, but have a fixed
 * order: by the other amount, then by days, then by key.
 */
export function rank(entries: Iterable<Tally>, metric: Metric) {
  const other = metric === "number" ? "duration" : "number";
  const sorted = [...entries].sort(
    (a, b) =>
      amountOf(b, metric) - amountOf(a, metric) ||
      amountOf(b, other) - amountOf(a, other) ||
      b.days - a.days ||
      (a.key < b.key ? -1 : 1),
  );
  let place = 0;
  return sorted.map((entry, index) => {
    const previous = sorted[index - 1];
    if (!previous || amountOf(previous, metric) !== amountOf(entry, metric)) {
      place = index + 1;
    }
    return { ...entry, rank: place };
  });
}

export const topKey = (
  plays: Play[],
  keyOf: (play: Play) => string,
  metric: Metric = "number",
) => rank(tally(plays, keyOf).values(), metric)[0]?.key;

export function total(plays: Play[]): Amount {
  let ms = 0;
  for (const play of plays) {
    ms += play.ms;
  }
  return { plays: plays.length, ms };
}

export function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[middle]!
    : ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
}
