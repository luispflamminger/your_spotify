import { median } from "./ranking";

const WINDOW_YEARS = 5;
const FORMATIVE_AGE = 18.5;
const MIN_SONGS = 5;
const MIN_SHARE = 0.05;
const MIN_AGE = 14;
const MAX_AGE = 99;
const CURVE_YEARS = 60;

/**
 * The curve that we compare with: new music gets the most plays, the share
 * halves about every six years, and a small rest stays for old music. It is a
 * fixed assumption, because we do not know what other people listen to.
 */
const expected = (age: number) => 0.5 ** (Math.max(0, age) / 6) + 0.02;

export interface ReleasedSong {
  song: string;
  releaseYear: number;
  plays: number;
}

/**
 * The "listening age": people keep the music of their late teens. So we look
 * for the five release years that are played much more than expected, and
 * assume that the user was between 16 and 21 then.
 */
export function earAge(songs: ReleasedSong[], year: number) {
  const plays = new Map<number, number>();
  let sum = 0;
  let sumExpected = 0;
  for (const song of songs) {
    const releaseYear = Math.min(song.releaseYear, year);
    plays.set(releaseYear, (plays.get(releaseYear) ?? 0) + song.plays);
    sum += song.plays;
  }
  if (sum === 0) {
    return undefined;
  }
  const oldest = Math.min(...plays.keys());
  // The curve has the same scale for people who play only new music.
  for (
    let current = Math.min(oldest, year - CURVE_YEARS);
    current <= year;
    current += 1
  ) {
    sumExpected += expected(year - current);
  }

  let best:
    | { from: number; to: number; share: number; ratio: number }
    | undefined;
  let bestScore = 0;
  for (let to = year; to >= oldest; to -= 1) {
    const from = to - WINDOW_YEARS + 1;
    let share = 0;
    let expectedShare = 0;
    for (let current = from; current <= to; current += 1) {
      share += (plays.get(current) ?? 0) / sum;
      expectedShare += expected(year - current) / sumExpected;
    }
    const songsInside = songs.filter(
      ({ releaseYear }) => releaseYear >= from && releaseYear <= to,
    ).length;
    const ratio = share / expectedShare;
    // Only the ratio would let a few old songs win against half of the plays.
    const score = share * Math.log(ratio);
    if (songsInside >= MIN_SONGS && share >= MIN_SHARE && score > bestScore) {
      best = { from, to, share, ratio };
      bestScore = score;
    }
  }
  if (!best) {
    return undefined;
  }
  const center = (best.from + best.to) / 2;
  const age = Math.round(year - (center - FORMATIVE_AGE));
  const clamped = Math.min(MAX_AGE, Math.max(MIN_AGE, age));
  return {
    age: clamped,
    birthYear: year - clamped,
    window: best,
    years: [...plays]
      .map(([releaseYear, count]) => ({
        year: releaseYear,
        share: count / sum,
      }))
      .sort((a, b) => a.year - b.year),
    medianYear: Math.round(
      median(
        songs.flatMap((song) =>
          Array.from({ length: song.plays }, () => song.releaseYear),
        ),
      ),
    ),
  };
}
