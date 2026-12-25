import { Play } from "./history";
import { Metric, rank, tally } from "./ranking";
import { weekdayOf, Zone } from "./time";
import { Daypart, DAYPARTS } from "./types";

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
const PEAK_HOURS = 3;

/** Listening time per hour of the day. A song from 9:58 counts for 9 and 10. */
export function hoursOfDay(plays: Play[], zone: Zone) {
  const hours = Array.from({ length: 24 }, () => 0);
  for (const { at, ms } of plays) {
    const end = zone.toLocal(at);
    for (let time = end - ms; time < end; ) {
      const next = Math.min(end, (Math.floor(time / HOUR_MS) + 1) * HOUR_MS);
      hours[Math.floor((time % DAY_MS) / HOUR_MS)]! += next - time;
      time = next;
    }
  }
  return hours;
}

/** The three hours in a row with the most music, also across midnight. */
export function findPeak(hours: number[]) {
  const sum = hours.reduce((a, b) => a + b, 0);
  let best = { hour: 0, ms: -1 };
  for (let hour = 0; hour < 24; hour += 1) {
    let ms = 0;
    for (let i = 0; i < PEAK_HOURS; i += 1) {
      ms += hours[(hour + i) % 24]!;
    }
    if (ms > best.ms) {
      best = { hour, ms };
    }
  }
  return { hour: best.hour, share: sum === 0 ? 0 : best.ms / sum };
}

/** How much stronger than an ordinary active hour the peak must be. */
const MIN_PEAK = 1.25;
/** Hours with less of the time are exceptions. */
const MIN_ACTIVE_SHARE = 0.01;

/**
 * Whether the three strongest hours stand out. Somebody with music from
 * morning to night has them too, but only by chance.
 */
export function hasPeak(hours: number[]) {
  const sum = hours.reduce((a, b) => a + b, 0);
  const active = hours.filter((ms) => ms >= sum * MIN_ACTIVE_SHARE).length;
  return (
    active <= 2 * PEAK_HOURS ||
    findPeak(hours).share >= (MIN_PEAK * PEAK_HOURS) / active
  );
}

export function weekdays(plays: Play[]) {
  const result = Array.from({ length: 7 }, () => 0);
  for (const play of plays) {
    result[weekdayOf(play.day)]! += play.ms;
  }
  return result;
}

export interface Run {
  from: number;
  /** Inclusive. */
  to: number;
}

const runLength = (run: Run) => run.to - run.from + 1;

/** Groups of days without a gap. `days` must be sorted and can repeat. */
export function findRuns(days: Iterable<number>) {
  const runs: Run[] = [];
  for (const day of days) {
    const last = runs.at(-1);
    if (last && day <= last.to + 1) {
      last.to = Math.max(last.to, day);
    } else {
      runs.push({ from: day, to: day });
    }
  }
  return runs;
}

/**
 * The run with the most days inside the period. A run can start before the
 * period and go on after it, `total` counts these days too.
 */
export function longestStreak(
  days: Iterable<number>,
  period: { from: number; to: number },
) {
  let best: (Run & { days: number; total: number }) | undefined;
  for (const run of findRuns(days)) {
    const from = Math.max(run.from, period.from);
    const to = Math.min(run.to, period.to - 1);
    const length = to - from + 1;
    if (length > (best?.days ?? 0)) {
      best = { from, to, days: length, total: runLength(run) };
    }
  }
  return best;
}

/** The artist that was played on the most days in a row. */
export function longestArtistStreak(plays: Play[]) {
  const daysByArtist = new Map<string, number[]>();
  for (const play of plays) {
    const days = daysByArtist.get(play.artist);
    if (days) {
      days.push(play.day);
    } else {
      daysByArtist.set(play.artist, [play.day]);
    }
  }
  let best: (Run & { artist: string; days: number }) | undefined;
  for (const [artist, days] of daysByArtist) {
    for (const run of findRuns(days)) {
      if (runLength(run) > (best?.days ?? 0)) {
        best = { ...run, artist, days: runLength(run) };
      }
    }
  }
  return best;
}

/** With more on the other days at the same hour, the weekday is by chance. */
const STANDS_OUT = 2;

/** An artist that belongs to one hour of the week, like Sunday at 10. */
export function findStandingDate(plays: Play[], minWeeks: number) {
  const slots = new Map<
    string,
    { artist: string; weekday: number; hour: number; days: number[] }
  >();
  const slotsPerArtist = new Map<string, number>();
  for (const play of plays) {
    const weekday = weekdayOf(play.day);
    const key = `${weekday}-${play.hour}-${play.artist}`;
    let slot = slots.get(key);
    if (!slot) {
      slot = { artist: play.artist, weekday, hour: play.hour, days: [] };
      slots.set(key, slot);
    }
    if (slot.days.at(-1) !== play.day) {
      slot.days.push(play.day);
      slotsPerArtist.set(
        play.artist,
        (slotsPerArtist.get(play.artist) ?? 0) + 1,
      );
    }
  }
  // An artist who is always played has a high count in each slot, so only the
  // part above the artist's average counts.
  let best:
    | {
        score: number;
        slot: typeof slots extends Map<string, infer S> ? S : never;
      }
    | undefined;
  for (const slot of slots.values()) {
    const { artist, weekday, hour, days } = slot;
    const score = days.length - (slotsPerArtist.get(artist) ?? 0) / (7 * 24);
    let others = 0;
    for (let other = 0; other < 7; other += 1) {
      others +=
        other === weekday
          ? 0
          : (slots.get(`${other}-${hour}-${artist}`)?.days.length ?? 0);
    }
    if (days.length < minWeeks || days.length < (others / 6) * STANDS_OUT) {
      continue;
    }
    if (score > (best?.score ?? 0)) {
      best = { score, slot };
    }
  }
  return best?.slot;
}

const NIGHT_END = 5;
const LATE = 2;

/** The play closest to the morning, and how often that happened. */
export function findLateNight(plays: Play[], zone: Zone, metric: Metric) {
  const night = plays.filter((play) => play.hour < NIGHT_END);
  let latest: { play: Play; time: number } | undefined;
  const nights = new Set<number>();
  for (const play of night) {
    const time = zone.toLocal(play.at) - play.day * DAY_MS;
    if (!latest || time > latest.time) {
      latest = { play, time };
    }
    if (play.hour >= LATE) {
      nights.add(play.day);
    }
  }
  const favourite = rank(tally(night, (play) => play.song).values(), metric)[0];
  return latest && favourite
    ? { play: latest.play, nights: nights.size, favourite }
    : undefined;
}

const partOf = (hour: number): Daypart =>
  hour >= 5 && hour < 11
    ? "morning"
    : hour >= 11 && hour < 17
      ? "day"
      : hour >= 17 && hour < 23
        ? "evening"
        : "night";

// Added on both sides of a ratio, so that few plays cannot give a large lift.
const SMOOTHING = 5;

/**
 * For each part of the day the artist who belongs to it more than to the rest
 * of the day. An artist gets one part at most.
 */
export function dayparts(plays: Play[], minPlays: number, minDays: number) {
  const byArtist = tally(plays, (play) => play.artist);
  const parts = DAYPARTS.map((part) => {
    const inPart = plays.filter((play) => partOf(play.hour) === part);
    return { part, plays: inPart, share: inPart.length / plays.length };
  });
  const candidates = parts.flatMap(({ part, plays: inPart, share }) =>
    [...tally(inPart, (play) => play.artist).values()]
      .filter((entry) => entry.plays >= minPlays && entry.days >= minDays)
      .map((entry) => ({
        part,
        share,
        artist: entry.key,
        plays: entry.plays,
        lift:
          (entry.plays + SMOOTHING) /
          (byArtist.get(entry.key)!.plays * share + SMOOTHING),
      })),
  );
  candidates.sort((a, b) => b.lift - a.lift || b.plays - a.plays);
  const chosen: typeof candidates = [];
  for (const candidate of candidates) {
    if (
      candidate.lift > 1 &&
      !chosen.some(
        ({ part, artist }) =>
          part === candidate.part || artist === candidate.artist,
      )
    ) {
      chosen.push(candidate);
    }
  }
  return chosen.sort(
    (a, b) => DAYPARTS.indexOf(a.part) - DAYPARTS.indexOf(b.part),
  );
}

/** Plays without a pause of more than 30 minutes. */
const SESSION_GAP_MS = 30 * 60_000;

export function findSessions(plays: Play[]) {
  const sessions: Play[][] = [];
  let end = -Infinity;
  for (const play of plays) {
    if (play.at - play.ms - end <= SESSION_GAP_MS) {
      sessions.at(-1)!.push(play);
    } else {
      sessions.push([play]);
    }
    end = play.at;
  }
  return sessions;
}
