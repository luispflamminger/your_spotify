import { SpotifyImage } from "../types";
import { get, getForText } from "./api";

export interface InsightArtist {
  id: string;
  name: string;
  images: SpotifyImage[];
}

export interface InsightSong {
  id: string;
  name: string;
  /** Cover of the album. */
  images: SpotifyImage[];
  artistId: string;
  artistName: string;
}

export interface Entities {
  artists: Record<string, InsightArtist>;
  songs: Record<string, InsightSong>;
}

export type InsightAnswer<T> = Entities & {
  /** Missing without plays, and until the first report is ready. */
  report?: T;
  /** A newer report comes in about a second. */
  updating: boolean;
};

export interface Era {
  from: number;
  to: number;
  ms: number;
  plays: number;
  artists: { id: string; ms: number; share: number }[];
  songIds: string[];
  family?: string;
}

export interface LifeReport {
  /** "2015-08". All month numbers count from here. */
  firstMonth: string;
  totals: number[];
  artists: { id: string; total: number; months: [number, number][] }[];
  families: { family: string; label: string; months: number[] }[];
  eras: Era[];
  firstPlays: {
    artistId: string;
    songId: string;
    day: string;
    month: number;
    fromStart: boolean;
  }[];
}

export interface RhythmYear {
  year: number;
  week: number[];
  middle: number;
  nightShare: number;
  weekendShare: number;
}

interface Streak {
  from: string;
  to: string;
  days: number;
}

export interface RhythmReport {
  firstDay: string;
  days: number[];
  years: RhythmYear[];
  /** The hour when the listening day of the user starts. */
  dayStart: number;
  streaks: { current?: Streak; longest: Streak };
  seasons: (number | null)[];
}

export interface Country {
  code: string;
  ms: number;
  plays: number;
  days: number;
  firstDay: string;
  lastDay: string;
  artistIds: string[];
  songIds: string[];
}

export interface Trip {
  countries: string[];
  from: string;
  to: string;
  days: number;
  ms: number;
  plays: number;
  artistIds: string[];
  songIds: string[];
}

export interface PlacesReport {
  coverage: number;
  enough: boolean;
  countries: Country[];
  trips: Trip[];
  home?: string;
}

export const DEVICES = {
  phone: "Phone",
  computer: "Computer",
  tv: "TV and console",
  speaker: "Speaker",
  car: "Car",
};
export type DeviceKind = keyof typeof DEVICES;

export interface DiscoveryReport {
  newArtists: { month: string; found: number; stayed: number | null }[];
  release: {
    coverage: number;
    byReleaseYear: { year: number; ms: number }[];
    byYear: {
      year: number;
      medianAge: number | null;
      newShare: number | null;
    }[];
  };
  concentration: {
    artists: number;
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
  skips?: {
    always: { songId: string; skips: number; starts: number }[];
    never: { songId: string; starts: number }[];
  };
  control: { year: number; shuffle: number; chosen: number }[];
  devices: { year: number; shares: Partial<Record<DeviceKind, number>> }[];
}

export interface PersonalRecord {
  kind:
    | "longest-session"
    | "latest-night"
    | "biggest-day"
    | "song-in-a-day"
    | "song-in-a-row"
    | "artist-in-a-day"
    | "most-artists"
    | "most-new-artists"
    | "longest-streak"
    | "longest-silence"
    | "most-loyal"
    | "earliest-morning";
  day: string;
  until?: string;
  songId?: string;
  artistId?: string;
  /** Plays of that artist in the time of the record, or since then. */
  artistPlays?: number;
  ms?: number;
  plays?: number;
  artists?: number;
  days?: number;
  months?: number;
  minute?: number;
  startMinute?: number;
}

export interface RecordsReport {
  records: PersonalRecord[];
  milestones: { play: number; day: string; at: number; songId: string }[];
  next?: { play: number; left: number; day?: string };
  total: number;
}

export interface Reports {
  life: LifeReport;
  rhythm: RhythmReport;
  places: PlacesReport;
  discovery: DiscoveryReport;
  records: RecordsReport;
}

export interface GenreNode {
  genre: string;
  label: string;
  family: string;
  durationMs: number;
  plays: number;
  artists: number;
  /** From -1 to 1. */
  x: number;
  y: number;
}

export interface GenreMap {
  nodes: GenreNode[];
  edges: { source: string; target: string; weight: number }[];
}

export const insightsApi = {
  report: <Name extends keyof Reports>(name: Name) =>
    getForText<InsightAnswer<Reports[Name]>>(`/insights/${name}`),
  day: (date: string) =>
    getForText<
      Entities & {
        date: string;
        ms: number;
        plays: { songId: string; minute: number; ms: number }[];
      }
    >(`/insights/day/${date}`),
  onThisDay: () =>
    getForText<
      Entities & {
        years: {
          year: number;
          date: string;
          plays: number;
          ms: number;
          songs: { songId: string; plays: number }[];
        }[];
      }
    >("/insights/on-this-day"),
  genreMap: (start?: Date) => get<GenreMap>("/genres/map", { start }),
  genre: (genre: string, start?: Date) =>
    getForText<
      Entities & {
        topArtists: { artistId: string; ms: number }[];
        songIds: string[];
        quarters: { quarter: string; ms: number }[];
      }
    >(`/insights/genre/${encodeURIComponent(genre)}`, { start }),
};
