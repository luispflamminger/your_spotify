import { ArtistGenre, GENRE_FAMILIES, GenreFamily } from "../genres";
import { findEras } from "./eras";
import { History, Play, Song } from "./history";
import { sumTallies, Tally, tallyBy, typicalOf } from "./tally";
import { dayKey, MINUTE_MS, monthKey } from "./time";

const ARTISTS_OF_ALL_TIME = 40;
const ARTISTS_PER_QUARTER = 5;
const ARTISTS_PER_ERA = 5;
const SONGS_PER_ERA = 50;
const FAVOURITES = 12;
/** An artist who was played once or twice is no favourite. */
const FAVOURITE_PLAYS = 3;
/** Before this, the first play is only the first one that was recorded. */
const WARM_UP_DAYS = 90;
const STEADY_MS_PER_DAY = 30 * MINUTE_MS;
const MIN_GENRE_COVERAGE = 0.5;

export interface Era {
  /** Positions in the list of months, both included. */
  from: number;
  to: number;
  ms: number;
  plays: number;
  /** Most typical first. */
  artists: { id: string; ms: number; share: number }[];
  songIds: string[];
  /** The most typical genre family, if enough genres are known. */
  family?: GenreFamily;
}

export interface LifeReport {
  /** "2015-08". Each list of months starts here. */
  firstMonth: string;
  /** Listening time in minutes per month. */
  totals: number[];
  artists: {
    id: string;
    total: number;
    /** Pairs of month and minutes, without the empty months. */
    months: [month: number, minutes: number][];
  }[];
  /** Empty until the genres of half of the music are known. */
  families: { family: GenreFamily; label: string; months: number[] }[];
  eras: Era[];
  /** Today's favourite artists, by the day of their first play. */
  firstPlays: {
    artistId: string;
    songId: string;
    day: string;
    month: number;
    /** Heard before the app knows the history. */
    fromStart: boolean;
  }[];
}

const toMinutes = (ms: number) => Math.round(ms / MINUTE_MS);

export function lifeReport(
  { plays: allPlays, today, start }: History,
  genres: Map<string, ArtistGenre[]>,
): LifeReport {
  const plays = allPlays.filter((play) => play.day >= start);
  const firstMonth = plays[0]!.month;
  const monthCount = plays.at(-1)!.month - firstMonth + 1;
  const perMonth = Array.from({ length: monthCount }, (): Play[] => []);
  for (const play of plays) {
    perMonth[play.month - firstMonth]!.push(play);
  }
  const months = perMonth.map((ofMonth) =>
    tallyBy(
      ofMonth,
      (play) => play.artist,
      (play) => play.ms,
    ),
  );
  const allTime = tallyBy(
    plays,
    (play) => play.artist,
    (play) => play.ms,
  );

  const familiesPerMonth = months.map((month) => toFamilies(month, genres));
  const known = familiesPerMonth.reduce((sum, month) => sum + month.total, 0);
  const genresKnown = known / allTime.total >= MIN_GENRE_COVERAGE;

  const eras = describeEras(
    perMonth,
    genresKnown ? familiesPerMonth : undefined,
  );

  const shown = new Set([
    ...allTime
      .ranked()
      .slice(0, ARTISTS_OF_ALL_TIME)
      .map(([id]) => id),
    ...topPerQuarter(months),
    ...eras.flatMap((era) => era.artists.map((artist) => artist.id)),
  ]);

  return {
    firstMonth: monthKey(firstMonth),
    totals: months.map((month) => toMinutes(month.total)),
    artists: allTime
      .ranked()
      .filter(([id]) => shown.has(id))
      .map(([id, total]) => ({
        id,
        total: toMinutes(total),
        months: months.flatMap((month, index) => {
          const minutes = toMinutes(month.get(id) ?? 0);
          return minutes > 0 ? [[index, minutes] as [number, number]] : [];
        }),
      })),
    families: genresKnown ? describeFamilies(familiesPerMonth) : [],
    eras,
    firstPlays: firstPlaysOfFavourites(plays, { today, start, firstMonth }),
  };
}

function toFamilies(
  artists: Tally<string>,
  genres: Map<string, ArtistGenre[]>,
) {
  const families = new Tally<GenreFamily>();
  for (const [id, ms] of artists) {
    for (const { family, weight } of genres.get(id) ?? []) {
      families.add(family, ms * weight);
    }
  }
  return families;
}

function describeFamilies(perMonth: Tally<GenreFamily>[]) {
  const total = new Tally<GenreFamily>();
  for (const month of perMonth) {
    for (const [family, ms] of month) {
      total.add(family, ms);
    }
  }
  return total
    .ranked()
    .map(([family]) => ({
      family,
      label: GENRE_FAMILIES[family],
      months: perMonth.map((month) => toMinutes(month.get(family) ?? 0)),
    }));
}

function topPerQuarter(months: Tally<string>[]) {
  const ids: string[] = [];
  for (let index = 0; index < months.length; index += 3) {
    ids.push(
      ...sumTallies(months.slice(index, index + 3))
        .ranked()
        .slice(0, ARTISTS_PER_QUARTER)
        .map(([id]) => id),
    );
  }
  return ids;
}

/**
 * On how many days each song was played. This says better than the plays what
 * belonged to an era: one night with a song on repeat does not.
 */
function daysPerSong(plays: Play[]) {
  const days = new Tally<Song>();
  const lastDay = new Map<Song, number>();
  for (const { song, day } of plays) {
    if (lastDay.get(song) !== day) {
      lastDay.set(song, day);
      days.add(song, 1);
    }
  }
  return days;
}

/** Time per artist, where one day counts for at most half an hour. */
function steadyTimePerArtist(plays: Play[]) {
  const times = new Tally<string>();
  const today = new Map<string, { day: number; ms: number }>();
  for (const { artist, day, ms } of plays) {
    const before = today.get(artist);
    const soFar = before?.day === day ? before.ms : 0;
    times.add(artist, Math.max(0, Math.min(ms, STEADY_MS_PER_DAY - soFar)));
    today.set(artist, { day, ms: soFar + ms });
  }
  return times;
}

function describeEras(
  perMonth: Play[][],
  familiesPerMonth?: Tally<GenreFamily>[],
): Era[] {
  const plays = perMonth.flat();
  const allArtists = steadyTimePerArtist(plays);
  const allSongs = daysPerSong(plays);
  const allFamilies = sumTallies(familiesPerMonth ?? []);
  return findEras(perMonth.map(steadyTimePerArtist)).map(({ from, to }) => {
    const inEra = perMonth.slice(from, to + 1).flat();
    const time = tallyBy(
      inEra,
      (play) => play.artist,
      (play) => play.ms,
    );
    const families = sumTallies(familiesPerMonth?.slice(from, to + 1) ?? []);
    return {
      from,
      to,
      ms: Math.round(time.total),
      plays: inEra.length,
      artists: typicalOf(steadyTimePerArtist(inEra), allArtists)
        .slice(0, ARTISTS_PER_ERA)
        .map(({ key }) => ({
          id: key,
          ms: Math.round(time.get(key)!),
          share: time.get(key)! / time.total,
        })),
      songIds: typicalOf(daysPerSong(inEra), allSongs)
        .slice(0, SONGS_PER_ERA)
        .map(({ key }) => key.id),
      family: typicalOf(families, allFamilies)[0]?.key,
    };
  });
}

function firstPlaysOfFavourites(
  plays: Play[],
  {
    today,
    start,
    firstMonth,
  }: { today: number; start: number; firstMonth: number },
) {
  const recent = plays.filter((play) => play.day > today - 365);
  const counts = tallyBy(
    recent,
    (play) => play.artist,
    () => 1,
  );
  const favourites = tallyBy(
    recent,
    (play) => play.artist,
    (play) => play.ms,
  )
    .ranked()
    .map(([id]) => id)
    .filter((id) => counts.get(id)! >= FAVOURITE_PLAYS)
    .slice(0, FAVOURITES);
  return favourites
    .map((artistId) => {
      const first = plays.find((play) => play.artist === artistId)!;
      return {
        artistId,
        songId: first.song.id,
        day: dayKey(first.day),
        month: first.month - firstMonth,
        fromStart: first.day < start + WARM_UP_DAYS,
      };
    })
    .sort((a, b) => (a.day < b.day ? -1 : 1));
}
