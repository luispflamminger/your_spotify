import { UNKNOWN_ALBUM } from "../../spotify/unknownNames";
import { findDayStart, weekendOf } from "../../tools/dayRhythm";
import { hoursOfDay } from "./habits";
import { History, Play } from "./history";
import { Period, PeriodKind, previousRange } from "./period";
import { Metric } from "./ranking";
import { firstPlays } from "./songs";
import { DAY_MS, monthOf, monthStart, toDay } from "./time";
import { measureTraits, TraitValues } from "./traits";
import { RecapAlbum, RecapArtist, RecapTrack } from "./types";

/** Before this many days, everything is "new", so nothing really is. */
const DISCOVERY_DAYS = 90;
export const MIN_ROLE_PLAYS = 50;
/**
 * Years with fewer plays than this say nothing about the user. For people who
 * listen little, it is a part of their strongest year instead.
 */
const MIN_YEAR_PLAYS = 500;
const MIN_YEAR_SHARE = 0.05;
/** The period before must be known from its start, up to this part of it. */
const MAX_UNKNOWN = 0.1;
/** The hours of the day need this part of the plays with a known clock. */
const MIN_HOME_SHARE = 0.5;
const MONTHS_AROUND = 12;

/** The plays with a local day in the range. Both lists are sorted. */
export const playsIn = (plays: Play[], range: { from: number; to: number }) =>
  plays.filter((play) => play.day >= range.from && play.day < range.to);

/** Everything that the slides of one period are made from. */
export class RecapContext {
  readonly plays: Play[];

  /** Plays until the end of the period, for "first heard" and the like. */
  readonly until: Play[];

  readonly previous?: { id: string; plays: Play[] };

  /** The plays for which the user's time zone gives the hour on the clock. */
  readonly atHome: Play[];

  readonly hours: number[];

  readonly firstBySong: Map<string, Play>;

  readonly firstByArtist: Map<string, Play>;

  private readonly versions = new Map<string, Map<string, number>>();

  private releaseBySong?: Map<string, { year: number; day?: number }>;

  private readonly firstEver: Map<string, Play>;

  private years?: Map<number, Play[]>;

  private yearTraits?: Map<number, TraitValues>;

  constructor(
    readonly history: History,
    readonly period: Period,
    readonly metric: Metric,
  ) {
    this.plays = playsIn(history.plays, period);
    this.until = history.plays.filter((play) => play.day < period.to);
    const previous = previousRange(period);
    if (
      previous &&
      this.firstDay <=
        previous.from + (previous.to - previous.from) * MAX_UNKNOWN
    ) {
      this.previous = {
        id: previous.id,
        plays: playsIn(history.plays, previous),
      };
    }
    this.atHome = this.playsAtHome(this.plays);
    this.hours = hoursOfDay(this.atHome, history.zone);
    this.firstBySong = firstPlays(this.until, (play) => play.song);
    this.firstByArtist = firstPlays(this.until, (play) => play.artist);
    this.firstEver = firstPlays(history.plays, (play) => play.artist);
    for (const { song, track } of this.until) {
      let tracks = this.versions.get(song);
      if (!tracks) {
        tracks = new Map();
        this.versions.set(song, tracks);
      }
      tracks.set(track, (tracks.get(track) ?? 0) + 1);
    }
  }

  /** A different minimum per kind of period. */
  byKind<T>(values: Record<PeriodKind, T>) {
    return values[this.period.kind];
  }

  /** The first day that we know. */
  get firstDay() {
    return this.history.plays[0]!.day;
  }

  /**
   * When the user heard something for the first time. Near the start of the
   * data, nobody knows: it was probably not the first time.
   */
  firstTime(first: Play) {
    return first.day >= this.firstDay + DISCOVERY_DAYS
      ? toIso(first.at)
      : undefined;
  }

  /** Whether the first play of something is a real discovery. */
  readonly isDiscovery = (first: Play) =>
    first.day >= this.period.from &&
    first.day >= this.firstDay + DISCOVERY_DAYS;

  get hasEarlierHistory() {
    return (
      this.firstDay + DISCOVERY_DAYS <= this.period.from ||
      this.period.kind === "all"
    );
  }

  private playsAtHome(plays: Play[]) {
    const { home } = this.history;
    return plays.filter(
      ({ country }) => country === undefined || country === home,
    );
  }

  /** Whether the hours of the day say something about the whole period. */
  get hasClock() {
    return this.atHome.length >= this.plays.length * MIN_HOME_SHARE;
  }

  /** The hour when the day of this user starts, see findDayStart. */
  get dayStart() {
    const hours = Array.from({ length: 24 }, () => 0);
    for (const { hour, ms } of this.playsAtHome(this.history.plays)) {
      hours[hour]! += ms;
    }
    return findDayStart(hours);
  }

  artist(id: string): RecapArtist {
    const { name, images } = this.history.artists.get(id)!;
    return { id, name, images };
  }

  album(id: string): RecapAlbum {
    const album = this.history.albums.get(id);
    return {
      id,
      name: album?.name ?? UNKNOWN_ALBUM,
      artist: this.history.artists.get(album?.artist ?? "")?.name,
      images: album?.images ?? [],
    };
  }

  /** The most played version of a song, if possible one with a cover. */
  song(song: string): RecapTrack {
    const { tracks, albums, artists } = this.history;
    const versions = [...this.versions.get(song)!]
      .map(([id, plays]) => {
        const album = albums.get(tracks.get(id)!.album);
        return { id, plays, album, hasCover: Boolean(album?.images.length) };
      })
      .sort(
        (a, b) =>
          Number(b.hasCover) - Number(a.hasCover) ||
          b.plays - a.plays ||
          (a.id < b.id ? -1 : 1),
      );
    const { id, album } = versions[0]!;
    const artist = artists.get(this.firstBySong.get(song)!.artist)!;
    return {
      id,
      name: tracks.get(id)!.name,
      artist: { id: artist.id, name: artist.name },
      album: album?.name ?? "",
      images: album?.images ?? [],
    };
  }

  /** The earliest known release of a song: a reissue is not new music. */
  release(song: string): { year?: number; day?: number } {
    if (!this.releaseBySong) {
      this.releaseBySong = new Map();
      for (const play of this.history.plays) {
        const album = this.history.albums.get(play.album);
        const known = this.releaseBySong.get(play.song);
        if (album?.releaseYear && !(known && known.year < album.releaseYear)) {
          const day = Math.min(
            known?.day ?? Infinity,
            album.releaseDay ?? Infinity,
          );
          this.releaseBySong.set(play.song, {
            year: album.releaseYear,
            day: Number.isFinite(day) ? day : undefined,
          });
        }
      }
    }
    return this.releaseBySong.get(song) ?? {};
  }

  /** All plays by calendar year, also the years after the period. */
  playsByYear() {
    if (!this.years) {
      this.years = new Map();
      for (const play of this.history.plays) {
        const year = new Date(play.day * DAY_MS).getUTCFullYear();
        const list = this.years.get(year);
        if (list) {
          list.push(play);
        } else {
          this.years.set(year, [play]);
        }
      }
    }
    return this.years;
  }

  traits(plays: Play[], from: number): TraitValues {
    const comparable = this.firstDay + DISCOVERY_DAYS <= from;
    const { firstEver } = this;
    const { zone } = this.history;
    const atHome = plays === this.plays ? this.atHome : this.playsAtHome(plays);
    return measureTraits({
      plays,
      hours:
        atHome.length < plays.length * MIN_HOME_SHARE
          ? undefined
          : plays === this.plays
            ? this.hours
            : hoursOfDay(atHome, zone),
      weekend: weekendOf(zone.name),
      isNewArtist: comparable
        ? (play) => firstEver.get(play.artist)!.day >= from
        : undefined,
      release: (play) => this.release(play.song),
    });
  }

  /**
   * The traits of all years with enough plays. Later years count too, so that
   * a year has the same role in each recap that shows it.
   */
  traitsByYear() {
    if (!this.yearTraits) {
      const all = [...this.playsByYear()];
      const largest = Math.max(...all.map(([, plays]) => plays.length));
      const enough = Math.min(
        MIN_YEAR_PLAYS,
        Math.max(MIN_ROLE_PLAYS, largest * MIN_YEAR_SHARE),
      );
      this.yearTraits = new Map(
        all
          .filter(([, plays]) => plays.length >= enough)
          .map(([year, plays]) => [year, this.traits(plays, toDay(year, 1))]),
      );
    }
    return this.yearTraits;
  }

  /**
   * The traits of the other months around this one. A month has few plays, so
   * a year would be a wrong scale for it.
   */
  traitsOfOtherMonths() {
    const month = monthOf(this.period.from);
    return Array.from({ length: 2 * MONTHS_AROUND + 1 }, (_, index) => {
      const other = month - MONTHS_AROUND + index;
      const from = monthStart(other);
      const plays =
        other === month
          ? []
          : playsIn(this.history.plays, { from, to: monthStart(other + 1) });
      return plays.length >= MIN_ROLE_PLAYS
        ? this.traits(plays, from)
        : undefined;
    }).filter((traits) => traits !== undefined);
  }
}

export const toIso = (at: number) => new Date(at).toISOString();
