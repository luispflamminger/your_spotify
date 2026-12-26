import { History, Play, Song } from "./history";
import { findStreaks } from "./rhythm";
import { findSessions, Session } from "./sessions";
import { tallyBy } from "./tally";
import { dayKey, MINUTE_MS, weekdayOf } from "./time";

const MILESTONES = [
  1, 1000, 5000, 10_000, 25_000, 50_000, 75_000, 100_000, 150_000, 200_000,
  300_000, 400_000, 500_000, 1_000_000,
];
/** After such a pause, the next play is the first one of the morning. */
const SLEEP_MS = 5 * 60 * MINUTE_MS;
/** Before this, a play belongs to the night. */
const MORNING_START = 4 * 60;
const NOON = 12 * 60;
const RATE_DAYS = 90;

interface RecordBase {
  /** Day of the record, "2024-02-29". */
  day: string;
  songId?: string;
  artistId?: string;
}

export type PersonalRecord = RecordBase &
  (
    | { kind: "longest-session"; ms: number; plays: number; start: number }
    | { kind: "biggest-day"; ms: number; plays: number }
    | { kind: "song-in-a-day"; plays: number }
    | { kind: "song-in-a-row"; plays: number }
    | { kind: "artist-in-a-day"; plays: number; ms: number }
    | { kind: "most-artists"; artists: number }
    | { kind: "most-new-artists"; artists: number }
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
  return {
    records: [
      ...sessionRecords(findSessions(plays)),
      ...dayRecords(plays),
      ...runRecords(history),
      ...earliestMorning(plays),
    ],
    milestones: MILESTONES.filter((count) => count <= plays.length).map(
      (count) => {
        const play = plays[count - 1]!;
        return {
          play: count,
          day: dayKey(play.day),
          at: play.at,
          songId: play.song.id,
        };
      },
    ),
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

function sessionRecords(sessions: Session[]): PersonalRecord[] {
  const session = maxBy(sessions, ({ ms }) => ms)!;
  const [first] = session.plays;
  const [artist] = tallyBy(
    session.plays,
    (play) => play.artist,
    (play) => play.ms,
  ).ranked();
  return [
    {
      kind: "longest-session",
      day: dayKey(first!.day),
      start: Math.round(first!.at - first!.ms),
      ms: Math.round(session.ms),
      plays: session.plays.length,
      artistId: artist![0],
    },
    ...latestNight(sessions),
  ];
}

/** The session from one day into the next morning that ended last. */
function latestNight(sessions: Session[]): PersonalRecord[] {
  const nights = sessions.filter(({ plays }) => {
    const [first, last] = [plays[0]!, plays.at(-1)!];
    return last.homeClock && last.day === first.day + 1 && last.minute < NOON;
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

function dayRecords(plays: Play[]): PersonalRecord[] {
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
  // On the first day, each artist is new.
  newArtists.delete(plays[0]!.day);
  const discoveryDay = maxBy(newArtists, ([, found]) => found.length);
  const allTime = tallyBy(plays, (play) => play.artist);

  return [
    {
      kind: "biggest-day",
      day: dayKey(biggest.day),
      ms: Math.round(biggest.ms),
      plays: biggest.plays.length,
      artistId: top(biggest.artists)[0],
    },
    {
      kind: "song-in-a-day",
      day: dayKey(songDay.day),
      plays: songPlays,
      songId: song.id,
    },
    {
      kind: "artist-in-a-day",
      day: dayKey(artistDay.day),
      plays: artistPlays,
      ms: Math.round(
        sumMs(artistDay.plays.filter((play) => play.artist === artistId)),
      ),
      artistId,
    },
    {
      kind: "most-artists",
      day: dayKey(mostArtists.day),
      artists: mostArtists.artists.size,
      artistId: top(mostArtists.artists)[0],
    },
    ...(discoveryDay
      ? [
          {
            kind: "most-new-artists" as const,
            day: dayKey(discoveryDay[0]),
            artists: discoveryDay[1].length,
            // Of the new artists, the one that was played most since then.
            artistId: maxBy(discoveryDay[1], (id) => allTime.get(id)!),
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
    {
      kind: "song-in-a-row",
      day: dayKey(bestRow.play.day),
      plays: bestRow.count,
      songId: bestRow.play.song.id,
    },
    {
      kind: "longest-streak",
      day: longest.from,
      until: longest.to,
      days: longest.days,
    },
    ...(silence.days > 0
      ? [
          {
            kind: "longest-silence" as const,
            day: dayKey(silence.from),
            until: dayKey(silence.to),
            days: silence.days,
          },
        ]
      : []),
    {
      kind: "most-loyal",
      day: dayKey(first.day),
      until: dayKey(last.day),
      months,
      plays: song.plays,
      songId: song.id,
    },
  ];
}

/** The earliest start on a weekday after a night without music. */
function earliestMorning(plays: Play[]): PersonalRecord[] {
  const mornings = plays.filter((play, index) => {
    const previous = plays[index - 1];
    return (
      previous &&
      play.homeClock &&
      weekdayOf(play.day) < 5 &&
      play.minute >= MORNING_START &&
      play.at - play.ms - previous.at >= SLEEP_MS
    );
  });
  const earliest = maxBy(mornings, (play) => -play.minute);
  return earliest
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

function nextMilestone({ plays, today }: History): RecordsReport["next"] {
  const play = MILESTONES.find((count) => count > plays.length);
  if (!play) {
    return undefined;
  }
  const left = play - plays.length;
  const recent = plays.filter((entry) => entry.day > today - RATE_DAYS).length;
  const days = Math.ceil((left * RATE_DAYS) / recent);
  // Nobody can say something about a date in ten years.
  return days < 3650
    ? { play, left, day: dayKey(today + days) }
    : { play, left };
}
