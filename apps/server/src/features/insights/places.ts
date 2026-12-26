import { History, Play, Song } from "./history";
import { Tally, tallyBy, typicalOf } from "./tally";
import { dayKey } from "./time";

/** Below this, the map would show more gaps than travels. */
const MIN_COVERAGE = 0.3;
const MIN_PLAYS = 50;
/** Home is where most days of the year before and after were. */
const HOME_WINDOW_DAYS = 365;
/** Who moves on all the time has no home, and so no trips from home. */
const MIN_HOME_SHARE = 0.5;
/** Days without music in the middle of a trip. */
const MAX_GAP_DAYS = 7;
const MIN_TRIP_PLAYS = 5;
const ARTISTS_PER_PLACE = 5;
const SONGS_PER_PLACE = 50;

export interface Soundtrack {
  /** Most typical for the place or the trip first. */
  artistIds: string[];
  songIds: string[];
}

export interface Trip extends Soundtrack {
  /** ISO 3166-1 alpha-2 codes, in the order of the visit. */
  countries: string[];
  from: string;
  to: string;
  /** Days from the first to the last one away. */
  days: number;
  ms: number;
  plays: number;
}

export interface PlacesReport {
  /** Share of the plays with a known country. */
  coverage: number;
  /** Enough is known to show the map. */
  enough: boolean;
  countries: ({
    code: string;
    ms: number;
    plays: number;
    days: number;
    firstDay: string;
    lastDay: string;
  } & Soundtrack)[];
  /** Newest first. */
  trips: Trip[];
  /** The country of most days. Missing for people who always travel. */
  home?: string;
}

export function placesReport({ plays }: History): PlacesReport {
  const located = plays.filter((play) => play.country);
  const coverage = located.length / plays.length;
  if (coverage < MIN_COVERAGE || located.length < MIN_PLAYS) {
    return { coverage, enough: false, countries: [], trips: [] };
  }
  const all = {
    artists: tallyBy(
      located,
      (play) => play.artist,
      (play) => play.ms,
    ),
    songs: tallyBy(located, (play) => play.song),
  };
  const byCountry = new Map<string, Play[]>();
  for (const play of located) {
    const ofCountry = byCountry.get(play.country!) ?? [];
    ofCountry.push(play);
    byCountry.set(play.country!, ofCountry);
  }
  const days = countryPerDay(located);
  const [home, homeDays] = tallyBy(days, (day) => day.country).ranked()[0]!;
  return {
    coverage,
    enough: true,
    countries: [...byCountry]
      .map(([code, ofCountry]) => ({
        code,
        ms: sumMs(ofCountry),
        plays: ofCountry.length,
        days: new Set(ofCountry.map((play) => play.day)).size,
        firstDay: dayKey(ofCountry[0]!.day),
        lastDay: dayKey(ofCountry.at(-1)!.day),
        ...soundtrackOf(ofCountry, all),
      }))
      .sort((a, b) => b.ms - a.ms),
    trips: findTrips(days)
      .map((trip) => {
        const onTrip = located.filter(
          (play) =>
            play.day >= trip.from &&
            play.day <= trip.to &&
            trip.countries.includes(play.country!),
        );
        return {
          countries: trip.countries,
          from: dayKey(trip.from),
          to: dayKey(trip.to),
          days: trip.to - trip.from + 1,
          ms: sumMs(onTrip),
          plays: onTrip.length,
          ...soundtrackOf(onTrip, all),
        };
      })
      .filter((trip) => trip.plays >= MIN_TRIP_PLAYS)
      .reverse(),
    // Somebody who moved has lived in two countries.
    home: homeDays >= (days.length * MIN_HOME_SHARE) / 2 ? home : undefined,
  };
}

const sumMs = (plays: Play[]) =>
  Math.round(plays.reduce((sum, play) => sum + play.ms, 0));

function soundtrackOf(
  plays: Play[],
  all: { artists: Tally<string>; songs: Tally<Song> },
): Soundtrack {
  const artists = tallyBy(
    plays,
    (play) => play.artist,
    (play) => play.ms,
  );
  const songs = tallyBy(plays, (play) => play.song);
  return {
    artistIds: typicalOf(artists, all.artists)
      .slice(0, ARTISTS_PER_PLACE)
      .map(({ key }) => key),
    songIds: typicalOf(songs, all.songs)
      .slice(0, SONGS_PER_PLACE)
      .map(({ key }) => key.id),
  };
}

export interface DayCountry {
  day: number;
  country: string;
}

/**
 * The country with the most plays of each day. A single play from another
 * country, for example through a VPN, does not make a trip.
 */
export function countryPerDay(
  plays: Pick<Play, "day" | "country">[],
): DayCountry[] {
  const days = new Map<number, Tally<string>>();
  for (const { day, country } of plays) {
    if (country) {
      const tally = days.get(day) ?? new Tally<string>();
      tally.add(country, 1);
      days.set(day, tally);
    }
  }
  return [...days].map(([day, tally]) => ({
    day,
    country: tally.ranked()[0]![0],
  }));
}

/**
 * Periods away from the home country. Home is the most frequent country of
 * the years around a day, so a move to another country is not an endless
 * trip. One day at home does not end a trip that goes on in the same country:
 * some plays without a connection count for the home country.
 */
export function findTrips(days: DayCountry[]) {
  const nearby = new Tally<string>();
  let first = 0;
  let next = 0;
  const trips: { countries: string[]; from: number; to: number }[] = [];
  let open: (typeof trips)[number] | undefined;
  let homeDays = 0;
  for (const { day, country } of days) {
    while (next < days.length && days[next]!.day <= day + HOME_WINDOW_DAYS) {
      nearby.add(days[next]!.country, 1);
      next += 1;
    }
    while (days[first]!.day < day - HOME_WINDOW_DAYS) {
      nearby.add(days[first]!.country, -1);
      first += 1;
    }
    const [home, daysAtHome] = nearby.ranked()[0]!;
    if (country === home || daysAtHome < nearby.total * MIN_HOME_SHARE) {
      homeDays += 1;
      continue;
    }
    const goesOn =
      open &&
      day - open.to <= MAX_GAP_DAYS + 1 &&
      (homeDays === 0 || (homeDays === 1 && open.countries.includes(country)));
    homeDays = 0;
    if (open && goesOn) {
      open.to = day;
      if (!open.countries.includes(country)) {
        open.countries.push(country);
      }
    } else {
      open = { countries: [country], from: day, to: day };
      trips.push(open);
    }
  }
  return trips;
}
