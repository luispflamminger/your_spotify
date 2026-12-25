import { Play } from "./history";
import { Bucket } from "./period";
import { Metric, rank, Tally } from "./ranking";

/** Splits sorted plays into the buckets of a period. */
export function splitIntoBuckets(plays: Play[], buckets: Bucket[]) {
  let index = 0;
  return buckets.map((bucket) => {
    const start = index;
    while (index < plays.length && plays[index]!.day < bucket.to) {
      index += 1;
    }
    return plays.slice(start, index);
  });
}

/**
 * The ranking of the artists after each month (or day, or year), when all
 * plays since the start of the period count. Shows how the final top list
 * came to be.
 */
export function artistRace(
  plays: Play[],
  buckets: Bucket[],
  laneCount: number,
  metric: Metric,
) {
  const totals = new Map<string, Tally>();
  const standings = splitIntoBuckets(plays, buckets).map((inBucket) => {
    for (const play of inBucket) {
      const entry = totals.get(play.artist) ?? {
        key: play.artist,
        plays: 0,
        ms: 0,
        days: 0,
      };
      entry.plays += 1;
      entry.ms += play.ms;
      totals.set(play.artist, entry);
    }
    return rank(totals.values(), metric);
  });

  const final = standings.at(-1) ?? [];
  // The position is unique for each artist, so that two lanes never overlap.
  const positions = standings.map(
    (standing) => new Map(standing.map(({ key }, index) => [key, index + 1])),
  );
  const lanes = final
    .slice(0, laneCount)
    .map((entry) => ({
      artist: entry.key,
      total: metric === "number" ? entry.plays : entry.ms,
      ranks: positions.map((position) => position.get(entry.key) ?? null),
    }));

  const leaders = standings.map((standing) => standing[0]?.key);
  let leadChanges = 0;
  let decision = { index: leaders.findIndex(Boolean), from: "" };
  leaders.forEach((leader, index) => {
    const previous = leaders[index - 1];
    if (leader && previous && leader !== previous) {
      leadChanges += 1;
      decision = { index, from: previous };
    }
  });
  return { lanes, leadChanges, decision };
}
