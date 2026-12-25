import { Play } from "./history";
import { Metric, rank, tally } from "./ranking";
import { DAY_MS } from "./time";

const MIN_GAP_DAYS = 180;

/**
 * An artist who was away for half a year or more and came back in the period.
 *
 * @param plays all plays until the end of the period
 * @param start of the period
 */
export function findComeback(
  plays: Play[],
  start: number,
  minBefore: number,
  minAfter: number,
) {
  const state = new Map<
    string,
    {
      count: number;
      last: Play;
      gap?: { before: Play; after: Play; playsBefore: number };
      after: number;
    }
  >();
  for (const play of plays) {
    const artist = state.get(play.artist);
    if (!artist) {
      state.set(play.artist, { count: 1, last: play, after: 0 });
      continue;
    }
    const gapDays = (play.at - artist.last.at) / DAY_MS;
    if (
      play.at >= start &&
      gapDays >= MIN_GAP_DAYS &&
      artist.count >= minBefore &&
      gapDays * DAY_MS >
        (artist.gap ? artist.gap.after.at - artist.gap.before.at : 0)
    ) {
      artist.gap = {
        before: artist.last,
        after: play,
        playsBefore: artist.count,
      };
      artist.after = 0;
    }
    if (artist.gap) {
      artist.after += 1;
    }
    artist.count += 1;
    artist.last = play;
  }

  let best;
  for (const [artist, { gap, after }] of state) {
    if (!gap || after < minAfter) {
      continue;
    }
    const gapDays = Math.floor((gap.after.at - gap.before.at) / DAY_MS);
    const score = gapDays * Math.log(after);
    if (!best || score > best.score) {
      best = { artist, score, gapDays, playsAfter: after, ...gap };
    }
  }
  return best;
}

const TOP_BEFORE = 20;
const FADED_RATE = 0.1;

/** How the artists of two ranges differ. */
export function compareArtists(now: Play[], before: Play[], metric: Metric) {
  const current = tally(now, (play) => play.artist);
  const previous = tally(before, (play) => play.artist);
  const share = (entries: typeof current, artist: string, plays: Play[]) =>
    (entries.get(artist)?.plays ?? 0) / plays.length;

  let smaller = 0;
  let larger = 0;
  const common: { artist: string; share: number }[] = [];
  for (const artist of new Set([...current.keys(), ...previous.keys()])) {
    const a = share(current, artist, now);
    const b = share(previous, artist, before);
    smaller += Math.min(a, b);
    larger += Math.max(a, b);
    if (a > 0 && b > 0) {
      common.push({ artist, share: Math.min(a, b) });
    }
  }
  const topBefore = rank(previous.values(), metric).slice(0, TOP_BEFORE);
  const topNow = rank(current.values(), metric).slice(0, TOP_BEFORE);
  return {
    overlap: larger === 0 ? 0 : smaller / larger,
    stayed: common
      .sort((a, b) => b.share - a.share || (a.artist < b.artist ? -1 : 1))
      .map(({ artist }) => artist),
    gone: topBefore
      .filter(
        ({ key }) =>
          share(current, key, now) <= share(previous, key, before) * FADED_RATE,
      )
      .map(({ key }) => key),
    arrived: topNow
      .filter(
        ({ key }) =>
          share(previous, key, before) <= share(current, key, now) * FADED_RATE,
      )
      .map(({ key }) => key),
  };
}
