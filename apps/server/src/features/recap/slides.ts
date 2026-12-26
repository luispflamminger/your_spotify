import { isDaytimePerson } from "../../tools/dayRhythm";
import { compareArtists, findComeback } from "./artists";
import { characteristic, findChapters } from "./chapters";
import { MIN_ROLE_PLAYS, RecapContext, toIso } from "./context";
import { earAge } from "./earAge";
import {
  dayparts,
  findLateNight,
  findPeak,
  hasPeak,
  findStandingDate,
  hoursOfDay,
  longestArtistStreak,
  longestStreak,
  weekdays,
} from "./habits";
import { Play } from "./history";
import { artistRace, splitIntoBuckets } from "./race";
import { amountOf, median, rank, tally, topKey, total } from "./ranking";
import {
  findLightning,
  findObsession,
  rankAlbums,
  songMilestones,
} from "./songs";
import { dayKey, monthKey, monthOf } from "./time";
import { rankTraits } from "./traits";
import { SlideOf } from "./types";

// Each function makes one slide, or nothing if the data says too little. An
// empty or random slide is worse than a shorter story.

const songOf = (play: Play) => play.song;
const artistOf = (play: Play) => play.artist;

export function opening(c: RecapContext): SlideOf<"opening"> {
  const first = c.plays[0]!;
  return {
    kind: "opening",
    track: c.song(first.song),
    at: toIso(first.at),
    firstHeardAt: c.firstTime(c.firstBySong.get(first.song)!),
    plays: c.plays.filter((play) => play.song === first.song).length,
  };
}

export function minutes(c: RecapContext): SlideOf<"minutes"> {
  const previous = c.previous?.plays.length ? c.previous : undefined;
  return {
    kind: "minutes",
    ...total(c.plays),
    songs: new Set(c.plays.map(songOf)).size,
    artists: new Set(c.plays.map(artistOf)).size,
    measured: c.plays.filter((play) => play.exact).length / c.plays.length,
    previous: previous && { period: previous.id, ms: total(previous.plays).ms },
  };
}

export function calendar(c: RecapContext): SlideOf<"calendar"> | undefined {
  const unit = c.period.kind === "all" ? "month" : "day";
  const keyOf = (play: Play) =>
    unit === "day" ? dayKey(play.day) : monthKey(monthOf(play.day));
  const cells = [...tally(c.plays, keyOf).values()];
  const activeDays = new Set(c.plays.map((play) => play.day)).size;
  if (activeDays < 5 || cells.length < 3) {
    return undefined;
  }
  // Nobody knows what was played before the first day of the data.
  const from = Math.max(c.period.from, c.firstDay);
  const best = cells.reduce((a, b) => (b.ms > a.ms ? b : a));
  return {
    kind: "calendar",
    unit,
    cells: cells.map(({ key, ms }) => ({ key, ms })),
    first: dayKey(from),
    last: dayKey(c.period.to - 1),
    activeDays,
    totalDays: c.period.to - from,
    best: { key: best.key, ms: best.ms },
  };
}

const MOMENTS = 9;
const BIG_DAY_FACTOR = 2;

export function bigDay(c: RecapContext): SlideOf<"bigDay"> | undefined {
  const days = [...tally(c.plays, (play) => String(play.day)).values()];
  const best = days.reduce((a, b) => (b.ms > a.ms ? b : a));
  const medianMs = median(days.map((day) => day.ms));
  if (days.length < 10 || best.ms < BIG_DAY_FACTOR * medianMs) {
    return undefined;
  }
  const plays = c.plays.filter((play) => play.day === Number(best.key));
  const artist = rank(tally(plays, artistOf).values(), c.metric)[0]!;
  // Different songs, spread over the day, always with the first and the last.
  const different = plays.filter(
    (play, index) =>
      plays.findIndex((other) => other.song === play.song) === index,
  );
  const count = Math.min(MOMENTS, different.length);
  const chosen = Array.from(
    { length: count },
    (_, index) =>
      different[
        Math.round((index * (different.length - 1)) / Math.max(1, count - 1))
      ]!,
  );
  return {
    kind: "bigDay",
    date: dayKey(Number(best.key)),
    plays: best.plays,
    ms: best.ms,
    medianMs,
    artist: { ...c.artist(artist.key), plays: artist.plays, ms: artist.ms },
    hours: hoursOfDay(plays, c.history.zone),
    moments: chosen.map((play) => ({
      at: toIso(play.at - play.ms),
      track: c.song(play.song),
    })),
  };
}

export function clock(c: RecapContext): SlideOf<"clock"> | undefined {
  if (
    !c.hasClock ||
    !hasPeak(c.hours) ||
    new Set(c.atHome.map((play) => play.day)).size < 5
  ) {
    return undefined;
  }
  const peak = findPeak(c.hours);
  return {
    kind: "clock",
    hours: c.hours,
    peakHour: peak.hour,
    peakShare: peak.share,
    weekdays: weekdays(c.atHome),
  };
}

export function sky(c: RecapContext): SlideOf<"sky"> | undefined {
  if (!c.hasClock) {
    return undefined;
  }
  const parts = dayparts(
    c.atHome,
    c.byKind({ month: 6, year: 15, all: 60 }),
    c.byKind({ month: 3, year: 5, all: 15 }),
  );
  if (parts.length < 3) {
    return undefined;
  }
  return {
    kind: "sky",
    parts: parts.map((part) => ({ ...part, artist: c.artist(part.artist) })),
  };
}

export function discovery(c: RecapContext): SlideOf<"discovery"> | undefined {
  if (!c.hasEarlierHistory) {
    return undefined;
  }
  const found = [...c.firstByArtist.values()].filter(c.isDiscovery);
  if (found.length < c.byKind({ month: 5, year: 5, all: 10 })) {
    return undefined;
  }
  const isNew = new Set(found.map(artistOf));
  const plays = c.plays.filter((play) => isNew.has(play.artist));
  const days = [...tally(found, (play) => String(play.day)).values()];
  const busiest = days.reduce((a, b) => (b.plays > a.plays ? b : a));
  return {
    kind: "discovery",
    count: found.length,
    share: c.period.kind === "all" ? undefined : plays.length / c.plays.length,
    top: rankArtists({ plays, metric: c.metric })
      .slice(0, 5)
      .map((entry) => ({
        ...c.artist(entry.key),
        firstAt: toIso(c.firstByArtist.get(entry.key)!.at),
        plays: entry.plays,
      })),
    buckets: splitIntoBuckets(found, c.period.buckets).map((inside, index) => ({
      key: c.period.buckets[index]!.key,
      count: inside.length,
    })),
    busiest: { date: dayKey(Number(busiest.key)), count: busiest.plays },
  };
}

export function lightning(c: RecapContext): SlideOf<"lightning"> | undefined {
  const found = findLightning(c.plays, c.firstBySong, c.isDiscovery, 5);
  return (
    found && {
      kind: "lightning",
      track: c.song(found.song),
      firstAt: toIso(found.plays[0]!.at),
      times: found.plays.map((play) => toIso(play.at)),
      plays: found.total,
    }
  );
}

type Ranked = Pick<RecapContext, "plays" | "metric">;

/** One play does not make a favourite. */
const isRepeated = ({ plays }: { plays: number }) => plays >= 2;

/** The songs of the period, best first. */
export const rankSongs = ({ plays, metric }: Ranked) =>
  rank([...tally(plays, songOf).values()].filter(isRepeated), metric);

export const rankArtists = ({ plays, metric }: Ranked) =>
  rank([...tally(plays, artistOf).values()].filter(isRepeated), metric);

type Ranking = ReturnType<typeof rankSongs>;

/** A shorter list is no list of favourites. */
const MIN_RANKING = 3;
const QUIZ_OPTIONS = 4;
const MIN_QUIZ_PLAYS = 3;

export function quiz(
  c: RecapContext,
  songs: Ranking,
): SlideOf<"quiz"> | undefined {
  const [first, second] = songs;
  // A question needs one right answer.
  if (
    !first ||
    first.plays < MIN_QUIZ_PLAYS ||
    songs.length < QUIZ_OPTIONS ||
    second!.rank === 1
  ) {
    return undefined;
  }
  // By name: this order does not give the answer away and stays the same.
  const options = songs
    .slice(0, QUIZ_OPTIONS)
    .map(({ key }) => c.song(key))
    .sort((a, b) => a.name.localeCompare(b.name) || (a.id < b.id ? -1 : 1));
  return {
    kind: "quiz",
    options,
    answer: c.song(first.key).id,
    plays: first.plays,
  };
}

export function topSong(
  c: RecapContext,
  songs: Ranking,
): SlideOf<"topSong"> | undefined {
  const top = songs[0];
  if (!top || top.plays < c.byKind({ month: 4, year: 5, all: 10 })) {
    return undefined;
  }
  const plays = c.plays.filter((play) => play.song === top.key);
  const ever = c.until.filter((play) => play.song === top.key);
  const days = [...tally(plays, (play) => String(play.day)).values()];
  const best = days.reduce((a, b) => (b.plays > a.plays ? b : a));
  return {
    kind: "topSong",
    track: c.song(top.key),
    plays: top.plays,
    ms: top.ms,
    milestones: songMilestones(ever).map(({ count, at }) => ({
      count,
      at: toIso(at),
    })),
    curve: splitIntoBuckets(plays, c.period.buckets).map((inside, index) => ({
      key: c.period.buckets[index]!.key,
      plays: inside.length,
    })),
    bestDay: { date: dayKey(Number(best.key)), plays: best.plays },
    playsEver: ever.length,
  };
}

export function topSongs(
  c: RecapContext,
  songs: Ranking,
): SlideOf<"topSongs"> | undefined {
  if (songs.length < MIN_RANKING) {
    return undefined;
  }
  return {
    kind: "topSongs",
    songs: songs
      .slice(0, 10)
      .map(({ key, plays, ms, rank: place }) => ({
        track: c.song(key),
        plays,
        ms,
        rank: place,
      })),
  };
}

export function albums(c: RecapContext): SlideOf<"albums"> | undefined {
  const best = rankAlbums(
    c.plays,
    c.byKind({ month: 4, year: 5, all: 6 }),
  ).filter(
    ({ album, plays }) =>
      c.history.albums.has(album) &&
      plays >= c.byKind({ month: 6, year: 10, all: 15 }),
  );
  if (best.length < 3) {
    return undefined;
  }
  return {
    kind: "albums",
    albums: best
      .slice(0, 5)
      .map(({ album, plays, ms, songs, favourite }) => ({
        ...c.album(album),
        plays,
        ms,
        songs,
        favourite: c.song(favourite).name,
      })),
  };
}

const LANES = 6;
/** Below this, chance decides who is in front. */
const MIN_LANE_PLAYS = 3;

export function race(c: RecapContext): SlideOf<"race"> | undefined {
  const { buckets } = c.period;
  const active = splitIntoBuckets(c.plays, buckets).filter(
    (inside) => inside.length > 0,
  );
  const result = artistRace(c.plays, buckets, LANES, c.metric);
  if (
    active.length < c.byKind({ month: 8, year: 5, all: 4 }) ||
    result.lanes.length < LANES ||
    (rankArtists(c)[LANES - 1]?.plays ?? 0) < MIN_LANE_PLAYS
  ) {
    return undefined;
  }
  return {
    kind: "race",
    metric: c.metric,
    buckets: buckets.map((bucket) => bucket.key),
    lanes: result.lanes.map((lane) => ({
      ...lane,
      artist: c.artist(lane.artist),
    })),
    leadChanges: result.leadChanges,
    decision: {
      bucket: buckets[result.decision.index]!.key,
      from: result.decision.from
        ? c.artist(result.decision.from).name
        : undefined,
    },
  };
}

export function topArtists(
  c: RecapContext,
  artists: Ranking,
): SlideOf<"topArtists"> | undefined {
  if (artists.length < MIN_RANKING) {
    return undefined;
  }
  const buckets = splitIntoBuckets(c.plays, c.period.buckets).map((inside) =>
    tally(inside, artistOf),
  );
  const all = total(c.plays);
  return {
    kind: "topArtists",
    metric: c.metric,
    artists: artists.slice(0, 5).map(({ key, plays, ms, rank: place }) => {
      const curve = buckets.map((bucket) => {
        const entry = bucket.get(key);
        return entry ? amountOf(entry, c.metric) : 0;
      });
      return {
        artist: c.artist(key),
        plays,
        ms,
        rank: place,
        share: amountOf({ plays, ms }, c.metric) / amountOf(all, c.metric),
        peak: c.period.buckets[curve.indexOf(Math.max(...curve))]!.key,
        curve,
      };
    }),
  };
}

export function fanCard(
  c: RecapContext,
  artists: Ranking,
): SlideOf<"fanCard"> | undefined {
  const top = artists[0];
  if (!top || top.plays < c.byKind({ month: 8, year: 10, all: 20 })) {
    return undefined;
  }
  const plays = c.plays.filter((play) => play.artist === top.key);
  const songs = rank(tally(plays, songOf).values(), "number");
  return {
    kind: "fanCard",
    artist: c.artist(top.key),
    plays: top.plays,
    ms: top.ms,
    share: top.plays / c.plays.length,
    firstHeardAt: c.firstTime(c.firstByArtist.get(top.key)!),
    songs: songs.length,
    days: top.days,
    streak: longestArtistStreak(plays)!.days,
    topTracks: songs
      .slice(0, 3)
      .map((song) => ({ ...c.song(song.key), plays: song.plays })),
  };
}

export function comeback(c: RecapContext): SlideOf<"comeback"> | undefined {
  const found = findComeback(
    c.until,
    c.period.start.getTime(),
    20,
    c.byKind({ month: 5, year: 10, all: 30 }),
  );
  if (!found) {
    return undefined;
  }
  return {
    kind: "comeback",
    artist: c.artist(found.artist),
    gapDays: found.gapDays,
    lastAt: toIso(found.before.at),
    returnedAt: toIso(found.after.at),
    playsBefore: found.playsBefore,
    playsAfter: found.playsAfter,
    track: c.song(found.after.song),
  };
}

export function obsession(
  c: RecapContext,
  exclude?: SlideOf<"lightning">,
): SlideOf<"obsession"> | undefined {
  const found = findObsession(
    c.plays,
    6,
    exclude && c.plays.find((play) => toIso(play.at) === exclude.firstAt)?.song,
  );
  if (!found) {
    return undefined;
  }
  const { day, song } = found[0]!;
  return {
    kind: "obsession",
    track: c.song(song),
    date: dayKey(day),
    times: found.map((play) => toIso(play.at)),
    dayPlays: c.plays.filter((play) => play.day === day).length,
  };
}

const MIN_CHAPTERS_PLAYS = 200;
const MIN_CHAPTER_PLAYS = 25;
/** Somebody who never plays an artist again has no chapters. */
const MIN_LEAD_PLAYS = 3;

export function chapters(c: RecapContext): SlideOf<"chapters"> | undefined {
  if (c.period.kind === "month" || c.plays.length < MIN_CHAPTERS_PLAYS) {
    return undefined;
  }
  const found = findChapters(
    c.plays,
    { from: Math.max(c.period.from, c.firstDay), to: c.period.to },
    {
      stepDays: c.byKind({ month: 1, year: 7, all: 61 }),
      minSteps: c.byKind({ month: 7, year: 5, all: 4 }),
      minChapters: 3,
      maxChapters: 5,
    },
  );
  if (!found || found.some(({ plays }) => plays.length < MIN_CHAPTER_PLAYS)) {
    return undefined;
  }
  const artists = found.map(({ plays }) =>
    characteristic(plays, c.plays, artistOf).slice(0, 3),
  );
  // Without a name of its own, a chapter says nothing.
  if (
    new Set(artists.map(([first]) => first)).size < found.length ||
    artists.some(
      ([first], index) =>
        found[index]!.plays.filter(({ artist }) => artist === first).length <
        MIN_LEAD_PLAYS,
    )
  ) {
    return undefined;
  }
  return {
    kind: "chapters",
    chapters: found.map(({ from, to, plays }, index) => ({
      from: dayKey(from),
      to: dayKey(to - 1),
      ...total(plays),
      artists: artists[index]!.map((id) => c.artist(id)),
      track: c.song(characteristic(plays, c.plays, songOf)[0]!),
    })),
  };
}

const MIN_RELEASE_COVERAGE = 0.6;
const MIN_AGE_PLAYS = 25;
const MIN_AGE_ARTISTS = 5;

export function listeningAge(c: RecapContext): SlideOf<"earAge"> | undefined {
  const released = [...tally(c.plays, songOf).values()].flatMap(
    ({ key, plays }) => {
      const { year } = c.release(key);
      return year === undefined
        ? []
        : [{ song: key, releaseYear: year, plays }];
    },
  );
  const known = released.reduce((sum, song) => sum + song.plays, 0);
  const coverage = known / c.plays.length;
  if (known < MIN_AGE_PLAYS || coverage < MIN_RELEASE_COVERAGE) {
    return undefined;
  }
  const year = Number(dayKey(c.period.to - 1).slice(0, 4));
  const result = earAge(released, year);
  if (!result) {
    return undefined;
  }
  const { from, to } = result.window;
  const artists = new Set(
    released
      .filter(({ releaseYear }) => releaseYear >= from && releaseYear <= to)
      .map(({ song }) => c.firstBySong.get(song)!.artist),
  );
  // Fans of one artist do not tell when they grew up.
  if (artists.size < MIN_AGE_ARTISTS) {
    return undefined;
  }
  // One play can be an accident.
  const oldest = released
    .filter((song) => song.plays >= 2)
    .sort((a, b) => a.releaseYear - b.releaseYear || b.plays - a.plays)[0];
  return {
    kind: "earAge",
    ...result,
    coverage,
    oldest: oldest && {
      track: c.song(oldest.song),
      year: oldest.releaseYear,
      plays: oldest.plays,
    },
  };
}

export function role(c: RecapContext): SlideOf<"role"> | undefined {
  if (c.plays.length < MIN_ROLE_PLAYS) {
    return undefined;
  }
  const { kind, id } = c.period;
  const others =
    kind === "month"
      ? c.traitsOfOtherMonths()
      : // All years together have no other years to compare with.
        kind === "all"
        ? []
        : otherYears(c, Number(id));
  const { traits, ownReference } = rankTraits(
    c.traits(c.plays, c.period.from),
    others,
  );
  return { kind: "role", role: traits[0]!.role, traits, ownReference };
}

const otherYears = (c: RecapContext, year: number) =>
  [...c.traitsByYear()]
    .filter(([other]) => other !== year)
    .map(([, traits]) => traits);

export function versus(c: RecapContext): SlideOf<"versus"> | undefined {
  const before = c.previous;
  if (
    !before ||
    before.plays.length < 50 ||
    c.plays.length < 50 ||
    // Nobody can stay or go if no artist came back at all.
    rankArtists(c).length === 0
  ) {
    return undefined;
  }
  const summarize = (plays: Play[]) => ({
    ...total(plays),
    songs: new Set(plays.map(songOf)).size,
    artists: new Set(plays.map(artistOf)).size,
  });
  const { overlap, stayed, gone, arrived } = compareArtists(
    c.plays,
    before.plays,
    c.metric,
  );
  const toArtists = (ids: string[]) =>
    ids.slice(0, 3).map((id) => c.artist(id));
  return {
    kind: "versus",
    previous: before.id,
    now: summarize(c.plays),
    before: summarize(before.plays),
    overlap,
    stayed: toArtists(stayed),
    gone: toArtists(gone),
    arrived: toArtists(arrived),
  };
}

const MIN_YEARS = 3;

export function years(c: RecapContext): SlideOf<"years"> | undefined {
  if (c.period.kind === "month") {
    return undefined;
  }
  const lastYear = Number(dayKey(c.period.to - 1).slice(0, 4));
  const traits = [...c.traitsByYear()].filter(([year]) => year <= lastYear);
  if (traits.length < MIN_YEARS) {
    return undefined;
  }
  return {
    kind: "years",
    years: traits.map(([year, values]) => {
      const plays = c.playsByYear().get(year)!;
      return {
        year,
        ...total(plays),
        running: c.period.running && year === lastYear,
        topArtist: c.artist(topKey(plays, artistOf, c.metric)!),
        role: rankTraits(values, otherYears(c, year)).traits[0]!.role,
      };
    }),
  };
}

export function standingDate(
  c: RecapContext,
): SlideOf<"standingDate"> | undefined {
  if (!c.hasClock) {
    return undefined;
  }
  const found = findStandingDate(
    c.atHome,
    c.byKind({ month: 4, year: 8, all: 25 }),
  );
  return (
    found && {
      kind: "standingDate",
      weekday: found.weekday,
      hour: found.hour,
      artist: c.artist(found.artist),
      dates: found.days.map(dayKey),
      totalWeeks: Math.ceil(
        (c.period.to - Math.max(c.period.from, c.firstDay)) / 7,
      ),
    }
  );
}

export function streak(c: RecapContext): SlideOf<"streak"> | undefined {
  const best = longestStreak(
    c.history.plays.map((play) => play.day),
    c.period,
  );
  if (!best || best.days < c.byKind({ month: 7, year: 10, all: 21 })) {
    return undefined;
  }
  const artist = longestArtistStreak(c.plays);
  return {
    kind: "streak",
    days: best.days,
    from: dayKey(best.from),
    to: dayKey(best.to),
    totalDays: best.total,
    artist:
      artist && artist.days >= 3
        ? {
            artist: c.artist(artist.artist),
            days: artist.days,
            from: dayKey(artist.from),
            to: dayKey(artist.to),
          }
        : undefined,
  };
}

/** Who is awake in more nights does not think of them as late. */
const MAX_NIGHT_SHARE = 1 / 3;

export function lateNight(c: RecapContext): SlideOf<"lateNight"> | undefined {
  if (!c.hasClock || !isDaytimePerson(c.dayStart)) {
    return undefined;
  }
  const found = findLateNight(c.atHome, c.history.zone, c.metric);
  const activeDays = new Set(c.atHome.map((play) => play.day)).size;
  if (
    !found ||
    found.nights < c.byKind({ month: 2, year: 5, all: 10 }) ||
    found.nights > activeDays * MAX_NIGHT_SHARE
  ) {
    return undefined;
  }
  return {
    kind: "lateNight",
    at: toIso(found.play.at),
    track: c.song(found.play.song),
    nights: found.nights,
    favourite: { ...c.song(found.favourite.key), plays: found.favourite.plays },
  };
}

const MIN_COUNTRY_COVERAGE = 0.8;
const MIN_TRIP_DAYS = 2;
/** Who spends less of the days in each country has no home. */
const MIN_COUNTRY_SHARE = 1 / 3;

export function travel(c: RecapContext): SlideOf<"travel"> | undefined {
  const located = c.plays.filter((play) => play.country);
  if (located.length < c.plays.length * MIN_COUNTRY_COVERAGE) {
    return undefined;
  }
  const countries = [...tally(located, (play) => play.country!).values()].sort(
    (a, b) => b.days - a.days || b.plays - a.plays,
  );
  const [first] = countries;
  const allDays = new Set(located.map((play) => play.day)).size;
  const home =
    first && first.days >= allDays * MIN_COUNTRY_SHARE ? first.key : undefined;

  // The longest stay abroad. A play from home ends it.
  let trip: Play[] = [];
  let current: Play[] = [];
  const daysOf = (plays: Play[]) =>
    plays.length ? plays.at(-1)!.day - plays[0]!.day + 1 : 0;
  for (const play of located) {
    if (play.country === home) {
      current = [];
      continue;
    }
    if (current[0]?.country !== play.country) {
      current = [];
    }
    current.push(play);
    if (daysOf(current) > daysOf(trip)) {
      trip = current;
    }
  }
  if (
    countries.length < 2 ||
    daysOf(trip) < MIN_TRIP_DAYS ||
    trip.length < 10
  ) {
    return undefined;
  }
  const artist = rank(tally(trip, artistOf).values(), c.metric)[0]!;
  return {
    kind: "travel",
    home,
    countries: countries
      .filter((country) => country.key === home || country.plays >= 3)
      .map(({ key, days, plays, ms }) => ({ code: key, days, plays, ms })),
    trip: {
      code: trip[0]!.country!,
      from: dayKey(trip[0]!.day),
      to: dayKey(trip.at(-1)!.day),
      artist: c.artist(artist.key),
      plays: trip.length,
    },
  };
}

const MIN_SKIPS = 40;
const MIN_STARTS = 20;
/** Below this, no artist was skipped often. */
const MIN_SKIP_RATE = 0.1;

/** @param skipsByArtist plays below 30 seconds, only known for imports */
export function skips(
  c: RecapContext,
  skipsByArtist: Map<string, number>,
): SlideOf<"skips"> | undefined {
  // Recorded plays have no skips: they would make each artist look loyal.
  const measured = c.plays.filter((play) => play.exact);
  let skipped = 0;
  for (const count of skipsByArtist.values()) {
    skipped += count;
  }
  if (skipped < MIN_SKIPS || measured.length < c.plays.length / 2) {
    return undefined;
  }
  const rates = [...tally(measured, artistOf).values()]
    .map(({ key, plays }) => {
      const count = skipsByArtist.get(key) ?? 0;
      return { key, starts: plays + count, skips: count };
    })
    .filter(
      ({ key, starts }) => starts >= MIN_STARTS && c.history.artists.has(key),
    )
    .sort(
      (a, b) => a.skips / a.starts - b.skips / b.starts || b.starts - a.starts,
    );
  const restless = rates.at(-1);
  if (
    !restless ||
    rates.length < 2 ||
    restless.skips / restless.starts < MIN_SKIP_RATE
  ) {
    return undefined;
  }
  const toSlide = ({ key, starts, skips: count }: (typeof rates)[number]) => ({
    artist: c.artist(key),
    starts,
    skips: count,
  });
  return {
    kind: "skips",
    starts: measured.length + skipped,
    skips: skipped,
    loyal: toSlide(rates[0]!),
    restless: toSlide(restless),
  };
}
