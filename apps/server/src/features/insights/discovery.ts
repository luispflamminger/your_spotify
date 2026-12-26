import { PlayPlatform } from "../../database/schemas/info";
import { History, Play, Song } from "./history";
import { tallyBy } from "./tally";
import { dayKey, monthKey, yearOfMonth } from "./time";

const YEAR_DAYS = 365;
/** At the start of the history, everything looks new. */
const WARM_UP_DAYS = 90;
/** Who is still played after this time has stayed. */
const STAY_DAYS = 90;
const LIST_LENGTH = 8;
const PLAYLIST_LENGTH = 50;

const COMEBACK = {
  gapDays: YEAR_DAYS,
  listeningDays: 100,
  before: 20,
  after: 10,
};
/** So many plays make a loved song, fewer for somebody with few plays. */
const lovedPlays = (plays: Play[]) =>
  Math.min(15, Math.max(5, Math.round(plays.length / 500)));
const ONE_HIT_SHARE = 0.9;
const OBSESSION_PLAYS = 5;

/** Statistics from the streaming history need it for most of the plays. */
const MIN_COVERAGE = 0.5;
const MIN_YEAR_COVERAGE = 0.3;
const MIN_YEAR_PLAYS = 100;
const MIN_YEAR_MONTHS = 6;
const MIN_SKIPS = 50;
const ALWAYS_SKIPPED = { starts: 8, rate: 0.6 };
const NEVER_SKIPPED_STARTS = 25;

export type DeviceKind = "phone" | "computer" | "tv" | "speaker" | "car";

const DEVICE_KINDS: Record<PlayPlatform, DeviceKind | undefined> = {
  ios: "phone",
  android: "phone",
  windows: "computer",
  mac: "computer",
  linux: "computer",
  web: "computer",
  tv: "tv",
  console: "tv",
  speaker: "speaker",
  car: "car",
  other: undefined,
};

/** The user chose the song, and it did not just come after another one. */
const CHOSEN = new Set(["clickrow", "playbtn", "backbtn"]);

export interface DiscoveryReport {
  /** Artists heard for the first time per month, after the first months. */
  newArtists: {
    month: string;
    found: number;
    /** Played again 90 days later. Null if that is still in the future. */
    stayed: number | null;
  }[];
  /** By listening time of the songs with a known year. */
  release: {
    coverage: number;
    byReleaseYear: { year: number; ms: number }[];
    /** Null if too few release years are known. */
    byYear: {
      year: number;
      medianAge: number | null;
      /** Released in the same year or the one before. */
      newShare: number | null;
    }[];
  };
  concentration: {
    artists: number;
    /** This many artists make half of the listening time. */
    artistsForHalf: number;
    byYear: { year: number; artists: number; artistsForHalf: number }[];
  };
  comebacks: {
    artistId: string;
    gapDays: number;
    left: string;
    returned: string;
    playsBefore: number;
    playsAfter: number;
  }[];
  forgotten: { songId: string; plays: number; lastDay: string }[];
  oneHits: { songId: string; plays: number; share: number }[];
  obsessions: { songId: string; day: string; plays: number }[];
  /** Missing without enough plays from the streaming history. */
  skips?: {
    always: { songId: string; skips: number; starts: number }[];
    never: { songId: string; starts: number }[];
  };
  /** Only the years with enough plays from the streaming history. */
  control: { year: number; shuffle: number; chosen: number }[];
  devices: { year: number; shares: Partial<Record<DeviceKind, number>> }[];
}

export function discoveryReport(history: History): DiscoveryReport {
  const { plays } = history;
  const byYear = groupByYear(plays);
  return {
    newArtists: newArtistsPerMonth(history),
    release: releaseYears(plays, byYear),
    concentration: {
      ...concentrationOf(plays),
      byYear: byYear
        .filter(([, ofYear]) => isLongEnough(ofYear))
        .map(([year, ofYear]) => ({ year, ...concentrationOf(ofYear) })),
    },
    comebacks: findComebacks(plays),
    ...songLists(history),
    skips: skipLists(history),
    control: control(byYear),
    devices: devices(byYear),
  };
}

/** A few weeks always have fewer artists than a complete year. */
const isLongEnough = (ofYear: Play[]) =>
  new Set(ofYear.map((play) => play.month)).size >= MIN_YEAR_MONTHS;

function groupByYear(plays: Play[]) {
  const years = new Map<number, Play[]>();
  for (const play of plays) {
    const year = yearOfMonth(play.month);
    const ofYear = years.get(year) ?? [];
    ofYear.push(play);
    years.set(year, ofYear);
  }
  return [...years].filter(([, ofYear]) => ofYear.length >= MIN_YEAR_PLAYS);
}

export function newArtistsPerMonth({
  plays,
  today,
  start,
}: Pick<History, "plays" | "today" | "start">) {
  const artists = new Map<string, { first: Play; last: Play }>();
  for (const play of plays) {
    const entry = artists.get(play.artist);
    if (entry) {
      entry.last = play;
    } else {
      artists.set(play.artist, { first: play, last: play });
    }
  }
  const months = new Map<number, { found: number; stayed: number }>();
  for (let month = plays[0]!.month; month <= plays.at(-1)!.month; month += 1) {
    months.set(month, { found: 0, stayed: 0 });
  }
  const tooRecent = new Set<number>();
  for (const { first, last } of artists.values()) {
    const month = months.get(first.month)!;
    month.found += 1;
    if (last.day - first.day >= STAY_DAYS) {
      month.stayed += 1;
    }
    if (first.day > today - STAY_DAYS) {
      tooRecent.add(first.month);
    }
  }
  const firstFull =
    plays.find((play) => play.day >= start + WARM_UP_DAYS)?.month ?? Infinity;
  return [...months]
    .filter(([month]) => month > firstFull)
    .map(([month, { found, stayed }]) => ({
      month: monthKey(month),
      found,
      stayed: tooRecent.has(month) ? null : stayed,
    }));
}

function weightedMedian(entries: [value: number, weight: number][]) {
  const total = entries.reduce((sum, [, weight]) => sum + weight, 0);
  let passed = 0;
  for (const [value, weight] of entries.sort((a, b) => a[0] - b[0])) {
    passed += weight;
    if (passed >= total / 2) {
      return value;
    }
  }
  return null;
}

function releaseYears(plays: Play[], byYear: [number, Play[]][]) {
  const sum = (list: Play[]) =>
    list.reduce((total, play) => total + play.ms, 0);
  const isKnown = (play: Play) => play.song.releaseYear !== undefined;
  const known = plays.filter(isKnown);
  return {
    coverage: sum(known) / sum(plays),
    byReleaseYear: [
      ...tallyBy(
        known,
        (play) => play.song.releaseYear,
        (play) => play.ms,
      ),
    ]
      .map(([year, ms]) => ({ year, ms: Math.round(ms) }))
      .sort((a, b) => a.year - b.year),
    byYear: byYear.map(([year, ofYear]) => {
      const knownOfYear = ofYear.filter(isKnown);
      const knownMs = sum(knownOfYear);
      if (knownMs / sum(ofYear) < MIN_YEAR_COVERAGE) {
        return { year, medianAge: null, newShare: null };
      }
      // An album can be released a few hours before its date.
      const age = (play: Play) => Math.max(0, year - play.song.releaseYear!);
      return {
        year,
        medianAge: weightedMedian(
          knownOfYear.map((play) => [age(play), play.ms]),
        ),
        newShare: sum(knownOfYear.filter((play) => age(play) <= 1)) / knownMs,
      };
    }),
  };
}

export function concentrationOf(plays: Pick<Play, "artist" | "ms">[]) {
  const artists = tallyBy(
    plays,
    (play) => play.artist,
    (play) => play.ms,
  );
  let passed = 0;
  const artistsForHalf =
    artists.ranked().findIndex(([, ms]) => {
      passed += ms;
      return passed >= artists.total / 2;
    }) + 1;
  return { artists: artists.size, artistsForHalf };
}

const comebackScore = ({
  gapDays,
  playsBefore,
  playsAfter,
}: DiscoveryReport["comebacks"][number]) =>
  Math.min(playsBefore, playsAfter) * Math.sqrt(gapDays);

/**
 * Artists who were played much, not at all for a year, and then again. A year
 * in which the user hardly played anything does not count.
 */
export function findComebacks(plays: Pick<Play, "artist" | "day">[]) {
  const daysOf = new Map<string, number[]>();
  for (const { artist, day } of plays) {
    const days = daysOf.get(artist) ?? [];
    days.push(day);
    daysOf.set(artist, days);
  }
  const listeningDays = [...new Set(plays.map((play) => play.day))];
  const wasListening = (from: number, to: number) =>
    listeningDays.filter((day) => day > from && day < to).length >=
    COMEBACK.listeningDays;
  return [...daysOf]
    .flatMap(([artistId, days]) => {
      let best = 0;
      for (let index = 1; index < days.length; index += 1) {
        const gap = days[index]! - days[index - 1]!;
        if (
          gap >= COMEBACK.gapDays &&
          index >= COMEBACK.before &&
          days.length - index >= COMEBACK.after &&
          gap > (best ? days[best]! - days[best - 1]! : 0) &&
          wasListening(days[index - 1]!, days[index]!)
        ) {
          best = index;
        }
      }
      return best
        ? [
            {
              artistId,
              gapDays: days[best]! - days[best - 1]!,
              left: dayKey(days[best - 1]!),
              returned: dayKey(days[best]!),
              playsBefore: best,
              playsAfter: days.length - best,
            },
          ]
        : [];
    })
    .sort((a, b) => comebackScore(b) - comebackScore(a))
    .slice(0, LIST_LENGTH);
}

function songLists({ plays, songs, today }: History) {
  const lastDay = new Map<Song, number>();
  const daily = new Map<Song, { day: number; count: number }>();
  const mostInADay = new Map<Song, { day: number; count: number }>();
  for (const { song, day } of plays) {
    lastDay.set(song, day);
    const open = daily.get(song);
    const count = open?.day === day ? open.count + 1 : 1;
    daily.set(song, { day, count });
    if (count > (mostInADay.get(song)?.count ?? 0)) {
      mostInADay.set(song, { day, count });
    }
  }
  const artistPlays = tallyBy(plays, (play) => play.artist);
  const loved = lovedPlays(plays);

  return {
    forgotten: songs
      .filter(
        (song) => song.plays >= loved && lastDay.get(song)! < today - YEAR_DAYS,
      )
      .sort((a, b) => b.plays - a.plays)
      .slice(0, PLAYLIST_LENGTH)
      .map((song) => ({
        songId: song.id,
        plays: song.plays,
        lastDay: dayKey(lastDay.get(song)!),
      })),
    oneHits: songs
      .map((song) => ({
        songId: song.id,
        plays: song.plays,
        share: song.plays / (artistPlays.get(song.artist) ?? Infinity),
      }))
      .filter(
        ({ plays: count, share }) => count >= loved && share >= ONE_HIT_SHARE,
      )
      .sort((a, b) => b.plays - a.plays)
      .slice(0, LIST_LENGTH),
    obsessions: [...mostInADay]
      .filter(([, { count }]) => count >= OBSESSION_PLAYS)
      .sort((a, b) => b[1].count - a[1].count)
      .slice(0, LIST_LENGTH)
      .map(([song, { day, count }]) => ({
        songId: song.id,
        day: dayKey(day),
        plays: count,
      })),
  };
}

function skipLists({ plays, songs }: History): DiscoveryReport["skips"] {
  const exact = plays.filter((play) => play.exact).length;
  const skips = songs.reduce((sum, song) => sum + song.skips, 0);
  if (exact / plays.length < MIN_COVERAGE || skips < MIN_SKIPS) {
    return undefined;
  }
  const starts = (song: Song) => song.plays + song.skips;
  return {
    always: songs
      .filter(
        (song) =>
          starts(song) >= ALWAYS_SKIPPED.starts &&
          song.skips / starts(song) >= ALWAYS_SKIPPED.rate,
      )
      .sort((a, b) => b.skips - a.skips)
      .slice(0, LIST_LENGTH)
      .map((song) => ({
        songId: song.id,
        skips: song.skips,
        starts: starts(song),
      })),
    never: songs
      .filter((song) => song.skips === 0 && song.plays >= NEVER_SKIPPED_STARTS)
      .sort((a, b) => b.plays - a.plays)
      .slice(0, LIST_LENGTH)
      .map((song) => ({ songId: song.id, starts: song.plays })),
  };
}

const enough = (known: Play[], all: Play[]) =>
  known.length >= MIN_YEAR_PLAYS && known.length / all.length >= MIN_COVERAGE;

function control(byYear: [number, Play[]][]) {
  return byYear.flatMap(([year, ofYear]) => {
    const known = ofYear.filter(
      (play) => play.reasonStart && play.shuffle !== undefined,
    );
    if (!enough(known, ofYear)) {
      return [];
    }
    const share = (test: (play: Play) => boolean) =>
      known.filter(test).length / known.length;
    return [
      {
        year,
        shuffle: share((play) => play.shuffle!),
        chosen: share((play) => CHOSEN.has(play.reasonStart!)),
      },
    ];
  });
}

function devices(byYear: [number, Play[]][]) {
  return byYear.flatMap(([year, ofYear]) => {
    const kindOf = (play: Play) => play.platform && DEVICE_KINDS[play.platform];
    const known = ofYear.filter(kindOf);
    if (!enough(known, ofYear)) {
      return [];
    }
    const kinds = tallyBy(known, kindOf, (play) => play.ms);
    return [
      {
        year,
        shares: Object.fromEntries(
          [...kinds].map(([kind, ms]) => [kind, ms / kinds.total]),
        ),
      },
    ];
  });
}
