import { findPeak, findSessions } from "./habits";
import { Play } from "./history";
import { tally, total } from "./ranking";
import { evenness } from "./songs";
import { weekdayOf } from "./time";
import { Role, ROLES, Trait } from "./types";

const HOUR_MS = 3_600_000;
const OLD_YEARS = 15;
const NEW_DAYS = 60;
const MIN_ALBUM_RUN = 4;
const SAMPLE_SIZE = 1000;
const MIN_RELEASE_COVERAGE = 0.5;
const MIN_OTHERS = 3;

/** One value per role, or undefined if the data does not allow it. */
export type TraitValues = Record<Role, number | undefined>;

interface TraitInput {
  plays: Play[];
  /** Listening time per hour of the day, if the user's clock is known. */
  hours: number[] | undefined;
  /** 0 is Monday. */
  weekend: number[];
  /** Whether the artist was heard for the first time in this range. */
  isNewArtist: ((play: Play) => boolean) | undefined;
  release: (play: Play) => { year?: number; day?: number };
}

/** Evenly spaced plays, so that people who listen more do not look different. */
function sample(plays: Play[]) {
  if (plays.length <= SAMPLE_SIZE) {
    return plays;
  }
  return Array.from(
    { length: SAMPLE_SIZE },
    (_, index) => plays[Math.floor((index * plays.length) / SAMPLE_SIZE)]!,
  );
}

/** Share of the plays that are part of an album played in one go. */
function albumRunShare(plays: Play[]) {
  let inRuns = 0;
  let songs = new Set<string>();
  let album = "";
  const close = () => {
    if (songs.size >= MIN_ALBUM_RUN) {
      inRuns += songs.size;
    }
  };
  for (const play of plays) {
    if (play.album !== album || songs.has(play.song)) {
      close();
      songs = new Set();
      album = play.album;
    }
    songs.add(play.song);
  }
  close();
  return inRuns / plays.length;
}

export function measureTraits({
  plays,
  hours,
  weekend,
  isNewArtist,
  release,
}: TraitInput): TraitValues {
  const share = (test: (play: Play) => boolean) =>
    plays.filter(test).length / plays.length;
  const artists = [...tally(plays, (play) => play.artist).values()];
  const sampled = sample(plays);
  const songs = new Set(sampled.map((play) => play.song)).size;
  const sampledArtists = [...tally(sampled, (play) => play.artist).values()];

  let withYear = 0;
  let old = 0;
  let withDay = 0;
  let fresh = 0;
  for (const play of plays) {
    const { year, day } = release(play);
    if (year !== undefined) {
      withYear += 1;
      old += new Date(play.at).getUTCFullYear() - year >= OLD_YEARS ? 1 : 0;
    }
    if (day !== undefined) {
      withDay += 1;
      fresh += play.day - day <= NEW_DAYS ? 1 : 0;
    }
  }
  const known = (count: number, covered: number) =>
    covered / plays.length >= MIN_RELEASE_COVERAGE
      ? count / covered
      : undefined;

  const allHours = hours?.reduce((a, b) => a + b, 0) || 1;
  const between = (from: number, to: number) =>
    hours && hours.slice(from, to).reduce((a, b) => a + b, 0) / allHours;

  return {
    lighthouse: Math.max(...artists.map((a) => a.plays)) / plays.length,
    cartographer: isNewArtist && share(isNewArtist),
    archivist: known(old, withYear),
    "first-in-line": known(fresh, withDay),
    "night-porter": hours && between(0, 5)! + between(23, 24)!,
    "early-bird": between(5, 9),
    "loop-pilot": 1 - songs / sampled.length,
    "album-purist": albumRunShare(plays),
    magpie: evenness(sampledArtists.map((a) => a.plays)),
    weekender: share((play) => weekend.includes(weekdayOf(play.day))),
    "long-hauler": total(plays).ms / findSessions(plays).length / HOUR_MS,
    clockwork: hours && findPeak(hours).share,
  };
}

/**
 * What we expect without knowing the user: mean and standard deviation. These
 * are our own rough values, not measurements of other people.
 */
const REFERENCE: Record<Role, { mean: number; deviation: number }> = {
  lighthouse: { mean: 0.08, deviation: 0.05 },
  cartographer: { mean: 0.25, deviation: 0.1 },
  archivist: { mean: 0.2, deviation: 0.12 },
  "first-in-line": { mean: 0.12, deviation: 0.08 },
  "night-porter": { mean: 0.12, deviation: 0.07 },
  "early-bird": { mean: 0.1, deviation: 0.06 },
  "loop-pilot": { mean: 0.3, deviation: 0.12 },
  "album-purist": { mean: 0.12, deviation: 0.09 },
  magpie: { mean: 0.82, deviation: 0.05 },
  weekender: { mean: 0.3, deviation: 0.07 },
  "long-hauler": { mean: 0.8, deviation: 0.3 },
  clockwork: { mean: 0.26, deviation: 0.06 },
};

/**
 * The traits with the most unusual first. The user's own other years count twice as
 * much as the fixed reference: a night owl is a night owl every year, but the
 * role should say what was special about this one.
 */
export function rankTraits(values: TraitValues, others: TraitValues[]) {
  const ownReference = others.length >= MIN_OTHERS;
  const result = ROLES.flatMap((role): Trait[] => {
    const value = values[role];
    if (value === undefined) {
      return [];
    }
    const { mean, deviation } = REFERENCE[role];
    const score = (value - mean) / deviation;
    const own = others
      .map((traits) => traits[role])
      .filter((entry) => entry !== undefined);
    if (!ownReference || own.length < MIN_OTHERS) {
      return [{ role, value, usual: mean, score }];
    }
    const usual = own.reduce((a, b) => a + b, 0) / own.length;
    const spread = Math.sqrt(
      own.reduce((sum, entry) => sum + (entry - usual) ** 2, 0) / own.length,
    );
    // Years that are almost equal must not make a tiny change look special.
    const ownScore = (value - usual) / Math.max(spread, deviation / 2);
    return [{ role, value, usual, score: (score + 2 * ownScore) / 3 }];
  });
  result.sort((a, b) => b.score - a.score);
  return { traits: result, ownReference };
}
