import { isDaytimePerson } from "../../tools/dayRhythm";
import { History, Play, Song } from "./history";
import { dayStartOf, findStreaks } from "./rhythm";
import { findSessions, Session } from "./sessions";
import { tallyBy } from "./tally";
import { dayKey, MINUTE_MS } from "./time";

const MILESTONES = [
  1, 100, 250, 500, 1000, 2500, 5000, 10_000, 25_000, 50_000, 75_000, 100_000,
  150_000, 200_000, 300_000, 400_000, 500_000, 1_000_000,
];
/** Smaller steps say nothing to somebody with a long history. */
const MIN_MILESTONE_SHARE = 0.01;
/** After such a pause, the next play is the first one of the morning. */
const SLEEP_MS = 5 * 60 * MINUTE_MS;
/** After this, a first song is not early for anybody. */
const EARLY_END = 9 * 60;
const MIN_MORNINGS = 10;
/** The next milestone needs a speed from some days, and must not be far. */
const RATE_DAYS = 90;
const MIN_RATE_DAYS = 14;
const MAX_WAIT_DAYS = 2 * 365;
/** In the first weeks, each artist is new. */
const WARM_UP_DAYS = 30;
/** Everybody reaches less than this. It is not worth a record. */
const MIN = {
  days: 5,
  songRepeats: 3,
  artistPlays: 5,
  artists: 5,
  newArtists: 3,
  streak: 3,
  silence: 7,
  loyalMonths: 3,
};

interface RecordBase {
  /** Day of the record, "2024-02-29". */
  day: string;
  songId?: string;
  artistId?: string;
}

export type PersonalRecord = RecordBase &
  (
    | {
        kind: "longest-session";
        ms: number;
        plays: number;
        start: number;
        artistPlays: number;
      }
    | { kind: "biggest-day"; ms: number; plays: number; artistPlays: number }
    | { kind: "song-in-a-day"; plays: number }
    | { kind: "song-in-a-row"; plays: number }
    | { kind: "artist-in-a-day"; plays: number; ms: number }
    | { kind: "most-artists"; artists: number }
    | { kind: "most-new-artists"; artists: number; artistPlays: number }
    | { kind: "longest-streak"; days: number; until: string }
    | { kind: "longest-silence"; days: number; until: string }
    | { kind: "latest-night"; minute: number; startMinute: number }
    | { kind: "earliest-morning"; minute: number }
    | { kind: "most-loyal"; months: number; plays: number; until: string }
  );

export interface RecordsReport {
  records: PersonalRecord[];
  milestones: { play: number; day: string; at: number; songId: string }[];
  /** When the next milestone comes, at the speed of the last 90 days. */
  next?: { play: number; left: number; day?: string };
  total: number;
}

export function recordsReport(history: History): RecordsReport {
  const { plays } = history;
  const dayStart = dayStartOf(plays);
  const sessions = findSessions(plays);
  return {
    records: [
      longestSession(sessions),
      ...(isDaytimePerson(dayStart) ? latestNight(sessions, dayStart) : []),
      ...dayRecords(history),
      ...runRecords(history),
      ...(isDaytimePerson(dayStart) ? earliestMorning(plays, dayStart) : []),
    ],
    milestones: MILESTONES.filter(
      (count) =>
        count === 1 ||
        (count <= plays.length && count >= plays.length * MIN_MILESTONE_SHARE),
    ).map((count) => {
      const play = plays[count - 1]!;
      return {
        play: count,
        day: dayKey(play.day),
        at: play.at,
        songId: play.song.id,
      };
    }),
    next: nextMilestone(history),
    total: plays.length,
  };
}

function maxBy<T>(items: Iterable<T>, value: (item: T) => number) {
  let best: T | undefined;
  let bestValue = -Infinity;
  for (const item of items) {
    const itemValue = value(item);
    if (itemValue > bestValue) {
      best = item;
      bestValue = itemValue;
    }
  }
  return best;
}

const sumMs = (plays: Play[]) => plays.reduce((sum, play) => sum + play.ms, 0);

function longestSession(sessions: Session[]): PersonalRecord {
  const session = maxBy(sessions, ({ ms }) => ms)!;
  const [first] = session.plays;
  const [artist] = tallyBy(
    session.plays,
    (play) => play.artist,
    (play) => play.ms,
  ).ranked();
  const artistId = artist![0];
  return {
    kind: "longest-session",
    day: dayKey(first!.day),
    start: Math.round(first!.at - first!.ms),
    ms: Math.round(session.ms),
    plays: session.plays.length,
    artistId,
    artistPlays: session.plays.filter((play) => play.artist === artistId)
      .length,
  };
}

/**
 * The session from one day into the next that ended last. If it ends hours
 * after the start of the day, it was not a night, but music for the sleep.
 */
function latestNight(sessions: Session[], dayStart: number): PersonalRecord[] {
  const nights = sessions.filter(({ plays }) => {
    const [first, last] = [plays[0]!, plays.at(-1)!];
    return (
      last.homeClock &&
      last.day === first.day + 1 &&
      last.minute < (dayStart + 3) * 60
    );
  });
  const night = maxBy(nights, ({ plays }) => plays.at(-1)!.minute);
  if (!night) {
    return [];
  }
  const last = night.plays.at(-1)!;
  return [
    {
      kind: "latest-night",
      day: dayKey(last.day),
      minute: last.minute,
      startMinute: night.plays[0]!.minute,
      songId: last.song.id,
    },
  ];
}

function dayRecords({ plays, start }: History): PersonalRecord[] {
  const days = new Map<number, Play[]>();
  const newArtists = new Map<number, string[]>();
  const knownArtists = new Set<string>();
  for (const play of plays) {
    const ofDay = days.get(play.day) ?? [];
    ofDay.push(play);
    days.set(play.day, ofDay);
    if (!knownArtists.has(play.artist)) {
      knownArtists.add(play.artist);
      const found = newArtists.get(play.day) ?? [];
      found.push(play.artist);
      newArtists.set(play.day, found);
    }
  }
  if (days.size < MIN.days) {
    return [];
  }
  const perDay = [...days].map(([day, ofDay]) => ({
    day,
    plays: ofDay,
    ms: sumMs(ofDay),
    artists: tallyBy(ofDay, (play) => play.artist),
    songs: tallyBy(ofDay, (play) => play.song),
  }));
  const top = <K>(tally: Map<K, number>) => maxBy(tally, ([, count]) => count)!;

  const biggest = maxBy(perDay, ({ ms }) => ms)!;
  const mostArtists = maxBy(perDay, ({ artists }) => artists.size)!;
  const songDay = maxBy(perDay, ({ songs }) => top(songs)[1])!;
  const [song, songPlays] = top<Song>(songDay.songs);
  const artistDay = maxBy(perDay, ({ artists }) => top(artists)[1])!;
  const [artistId, artistPlays] = top(artistDay.artists);
  const discoveryDay = maxBy(
    [...newArtists].filter(([day]) => day >= start + WARM_UP_DAYS),
    ([, found]) => found.length,
  );
  const allTime = tallyBy(plays, (play) => play.artist);
  // Of the new artists, the one that was played most since then.
  const discovery =
    discoveryDay && maxBy(discoveryDay[1], (id) => allTime.get(id)!)!;

  return [
    {
      kind: "biggest-day",
      day: dayKey(biggest.day),
      ms: Math.round(biggest.ms),
      plays: biggest.plays.length,
      artistId: top(biggest.artists)[0],
      artistPlays: top(biggest.artists)[1],
    },
    ...(songPlays >= MIN.songRepeats
      ? [
          {
            kind: "song-in-a-day" as const,
            day: dayKey(songDay.day),
            plays: songPlays,
            songId: song.id,
          },
        ]
      : []),
    ...(artistPlays >= MIN.artistPlays
      ? [
          {
            kind: "artist-in-a-day" as const,
            day: dayKey(artistDay.day),
            plays: artistPlays,
            ms: Math.round(
              sumMs(artistDay.plays.filter((play) => play.artist === artistId)),
            ),
            artistId,
          },
        ]
      : []),
    ...(mostArtists.artists.size >= MIN.artists
      ? [
          {
            kind: "most-artists" as const,
            day: dayKey(mostArtists.day),
            artists: mostArtists.artists.size,
            artistId: top(mostArtists.artists)[0],
          },
        ]
      : []),
    ...(discoveryDay && discoveryDay[1].length >= MIN.newArtists
      ? [
          {
            kind: "most-new-artists" as const,
            day: dayKey(discoveryDay[0]),
            artists: discoveryDay[1].length,
            artistId: discovery!,
            artistPlays: allTime.get(discovery!)!,
          },
        ]
      : []),
  ];
}

function runRecords({ plays, today }: History): PersonalRecord[] {
  const { longest } = findStreaks(plays, today);
  let row = 0;
  let bestRow = { count: 0, play: plays[0]! };
  let silence = { days: 0, from: plays[0]!.day, to: plays[0]!.day };
  const loyal = new Map<Song, { months: number; first: Play; last: Play }>();
  for (const [index, play] of plays.entries()) {
    const previous = plays[index - 1];
    row = previous?.song === play.song ? row + 1 : 1;
    if (row > bestRow.count) {
      bestRow = { count: row, play };
    }
    const days = previous ? play.day - previous.day - 1 : 0;
    if (days > silence.days) {
      silence = { days, from: previous!.day + 1, to: play.day - 1 };
    }
    const entry = loyal.get(play.song);
    if (!entry) {
      loyal.set(play.song, { months: 1, first: play, last: play });
    } else {
      entry.months += entry.last.month === play.month ? 0 : 1;
      entry.last = play;
    }
  }
  const [song, { months, first, last }] = maxBy(
    loyal,
    ([{ plays: count }, entry]) => entry.months + count / plays.length,
  )!;
  return [
    ...(bestRow.count >= MIN.songRepeats
      ? [
          {
            kind: "song-in-a-row" as const,
            day: dayKey(bestRow.play.day),
            plays: bestRow.count,
            songId: bestRow.play.song.id,
          },
        ]
      : []),
    ...(longest.days >= MIN.streak
      ? [
          {
            kind: "longest-streak" as const,
            day: longest.from,
            until: longest.to,
            days: longest.days,
          },
        ]
      : []),
    ...(silence.days >= MIN.silence
      ? [
          {
            kind: "longest-silence" as const,
            day: dayKey(silence.from),
            until: dayKey(silence.to),
            days: silence.days,
          },
        ]
      : []),
    ...(months >= MIN.loyalMonths
      ? [
          {
            kind: "most-loyal" as const,
            day: dayKey(first.day),
            until: dayKey(last.day),
            months,
            plays: song.plays,
            songId: song.id,
          },
        ]
      : []),
  ];
}

/** The earliest start after a night without music. */
function earliestMorning(plays: Play[], dayStart: number): PersonalRecord[] {
  const mornings = plays.filter((play, index) => {
    const previous = plays[index - 1];
    return (
      previous &&
      play.homeClock &&
      play.minute >= dayStart * 60 &&
      play.minute < EARLY_END &&
      play.at - play.ms - previous.at >= SLEEP_MS
    );
  });
  const earliest = maxBy(mornings, (play) => -play.minute);
  return earliest && mornings.length >= MIN_MORNINGS
    ? [
        {
          kind: "earliest-morning",
          day: dayKey(earliest.day),
          minute: earliest.minute,
          songId: earliest.song.id,
        },
      ]
    : [];
}

function nextMilestone({
  plays,
  today,
  start,
}: History): RecordsReport["next"] {
  const play = MILESTONES.find((count) => count > plays.length);
  if (!play) {
    return undefined;
  }
  const left = play - plays.length;
  const rateDays = Math.min(RATE_DAYS, today - start + 1);
  const recent = plays.filter((entry) => entry.day > today - rateDays).length;
  const days = Math.ceil((left * rateDays) / recent);
  return rateDays >= MIN_RATE_DAYS && days <= MAX_WAIT_DAYS
    ? { play, left, day: dayKey(today + days) }
    : { play, left };
}
