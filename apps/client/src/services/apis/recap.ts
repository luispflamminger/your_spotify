import { SpotifyImage } from "../types";
import { getForText } from "./api";

// The types of the server, see apps/server/src/features/recap/types.ts.

export type RecapKind = "month" | "year" | "all";

export interface RecapArtist {
  id: string;
  name: string;
  images: SpotifyImage[];
}

export interface RecapAlbum {
  id: string;
  name: string;
  artist?: string;
  images: SpotifyImage[];
}

export interface RecapTrack {
  id: string;
  name: string;
  artist: { id: string; name: string };
  album: string;
  images: SpotifyImage[];
}

/** Plays and listening time of a song, an artist or an album. */
export interface Amount {
  plays: number;
  ms: number;
}

/** Equal amounts share a rank: 1, 2, 2, 4. */
type Placed<T> = T & Amount & { rank: number };

export const DAYPARTS = ["morning", "day", "evening", "night"] as const;
export type Daypart = (typeof DAYPARTS)[number];

export const ROLES = [
  "lighthouse",
  "cartographer",
  "archivist",
  "first-in-line",
  "night-porter",
  "early-bird",
  "loop-pilot",
  "album-purist",
  "magpie",
  "weekender",
  "long-hauler",
  "clockwork",
] as const;
export type Role = (typeof ROLES)[number];

/** One characteristic of the listening, for example the share at night. */
export interface Trait {
  role: Role;
  value: number;
  /** The user's other years or months, or our fixed reference. */
  usual: number;
  /** How unusual the value is, in standard deviations. */
  score: number;
}

export interface RecapYear extends Amount {
  year: number;
  running: boolean;
  topArtist: RecapArtist;
  role: Role;
}

export type RecapSlide =
  | {
      kind: "opening";
      track: RecapTrack;
      at: string;
      /** Missing if it was near the start of the data: nobody knows then. */
      firstHeardAt?: string;
      /** Plays in the period. */
      plays: number;
    }
  | ({
      kind: "minutes";
      songs: number;
      artists: number;
      /** Share of the time that was measured, and not the track length. */
      measured: number;
      previous?: { period: string; ms: number };
    } & Amount)
  | {
      kind: "calendar";
      unit: "day" | "month";
      /** Without the empty ones. */
      cells: { key: string; ms: number }[];
      first: string;
      last: string;
      activeDays: number;
      totalDays: number;
      best: { key: string; ms: number };
    }
  | ({
      kind: "bigDay";
      date: string;
      /** Of all days with music. */
      medianMs: number;
      artist: RecapArtist & Amount;
      hours: number[];
      /** The first and the last play and some between them. */
      moments: { at: string; track: RecapTrack }[];
    } & Amount)
  | {
      kind: "clock";
      /** Milliseconds for each hour of the day. */
      hours: number[];
      /** The three hours with the most music start here. */
      peakHour: number;
      peakShare: number;
      /** Milliseconds from Monday to Sunday. */
      weekdays: number[];
    }
  | {
      kind: "sky";
      parts: {
        part: Daypart;
        share: number;
        artist: RecapArtist;
        plays: number;
        /** How much more than usual the artist is played then. */
        lift: number;
      }[];
    }
  | {
      kind: "genres";
      genres: {
        genre: string;
        label: string;
        family: string;
        ms: number;
        share: number;
        artists: string[];
      }[];
      count: number;
      coverage: number;
    }
  | {
      kind: "discovery";
      count: number;
      /** Share of the plays that belong to new artists. Not for "all". */
      share?: number;
      top: (RecapArtist & { firstAt: string; plays: number })[];
      buckets: { key: string; count: number }[];
      busiest: { date: string; count: number };
    }
  | {
      kind: "lightning";
      track: RecapTrack;
      firstAt: string;
      times: string[];
      plays: number;
    }
  | { kind: "quiz"; options: RecapTrack[]; answer: string; plays: number }
  | ({
      kind: "topSong";
      track: RecapTrack;
      milestones: { count: number; at: string }[];
      curve: { key: string; plays: number }[];
      bestDay: { date: string; plays: number };
      /** Plays since the first one, also before the period. */
      playsEver: number;
    } & Amount)
  | { kind: "topSongs"; songs: Placed<{ track: RecapTrack }>[] }
  | {
      kind: "albums";
      albums: (RecapAlbum & Amount & { songs: number; favourite: string })[];
    }
  | {
      kind: "race";
      metric: "number" | "duration";
      buckets: string[];
      lanes: { artist: RecapArtist; ranks: (number | null)[]; total: number }[];
      leadChanges: number;
      /** When the winner took the lead for good. */
      decision: { bucket: string; from?: string };
    }
  | {
      kind: "topArtists";
      metric: "number" | "duration";
      artists: Placed<{
        artist: RecapArtist;
        share: number;
        peak: string;
        curve: number[];
      }>[];
    }
  | ({
      kind: "fanCard";
      artist: RecapArtist;
      share: number;
      firstHeardAt?: string;
      songs: number;
      days: number;
      streak: number;
      topTracks: (RecapTrack & { plays: number })[];
    } & Amount)
  | {
      kind: "comeback";
      artist: RecapArtist;
      gapDays: number;
      lastAt: string;
      returnedAt: string;
      playsBefore: number;
      playsAfter: number;
      track: RecapTrack;
    }
  | {
      kind: "obsession";
      track: RecapTrack;
      date: string;
      times: string[];
      /** All plays of that day. */
      dayPlays: number;
    }
  | {
      kind: "chapters";
      chapters: ({
        from: string;
        to: string;
        artists: RecapArtist[];
        track: RecapTrack;
      } & Amount)[];
    }
  | {
      kind: "earAge";
      age: number;
      birthYear: number;
      window: { from: number; to: number; share: number; ratio: number };
      years: { year: number; share: number }[];
      medianYear: number;
      /** Share of the plays with a known release year. */
      coverage: number;
      oldest?: { track: RecapTrack; year: number; plays: number };
    }
  | {
      kind: "role";
      role: Role;
      traits: Trait[];
      /** Whether the user's own other years or months are the reference. */
      ownReference: boolean;
    }
  | {
      kind: "versus";
      previous: string;
      now: Amount & { songs: number; artists: number };
      before: Amount & { songs: number; artists: number };
      overlap: number;
      stayed: RecapArtist[];
      gone: RecapArtist[];
      arrived: RecapArtist[];
    }
  | { kind: "years"; years: RecapYear[] }
  | {
      kind: "standingDate";
      /** 0 is Monday. */
      weekday: number;
      hour: number;
      artist: RecapArtist;
      dates: string[];
      totalWeeks: number;
    }
  | {
      kind: "streak";
      days: number;
      from: string;
      to: string;
      /** The streak started before or went on after the period. */
      totalDays: number;
      artist?: { artist: RecapArtist; days: number; from: string; to: string };
    }
  | {
      kind: "lateNight";
      at: string;
      track: RecapTrack;
      nights: number;
      favourite: RecapTrack & { plays: number };
    }
  | {
      kind: "travel";
      /** Missing if the user moved on all the time. */
      home?: string;
      countries: ({ code: string; days: number } & Amount)[];
      trip: {
        code: string;
        from: string;
        to: string;
        artist: RecapArtist;
        plays: number;
      };
    }
  | {
      kind: "skips";
      starts: number;
      skips: number;
      loyal: { artist: RecapArtist; starts: number; skips: number };
      restless: { artist: RecapArtist; starts: number; skips: number };
    }
  | ({
      kind: "summary";
      artists: RecapArtist[];
      songs: RecapTrack[];
      genre?: string;
      role?: Role;
    } & Amount);

export type SlideOf<K extends RecapSlide["kind"]> = Extract<
  RecapSlide,
  { kind: K }
>;

/** What the generated cover of a period is drawn from. */
export interface RecapCover {
  /** One tile per month, day or year, see Period.buckets. */
  tiles: {
    key: string;
    ms: number;
    /** The hour with the most music, or null without plays. */
    hour: number | null;
    /** Position of the most played artist in `artists`, or null. */
    artist: number | null;
  }[];
  /** The colours of these pictures colour the cover. */
  artists: { name: string; images: SpotifyImage[] }[];
}

export interface Recap {
  period: string;
  kind: RecapKind;
  start: string;
  end: string;
  running: boolean;
  /** IANA name. All dates of the slides are shown in this time zone. */
  timezone: string;
  /** What decides the order of songs and artists. */
  metric: "number" | "duration";
  cover: RecapCover;
  slides: RecapSlide[];
}

export interface RecapMonth extends Amount {
  period: string;
  running: boolean;
  topArtist: RecapArtist;
  topArtistPlays: number;
}

export interface RecapPeriod extends RecapMonth {
  cover: RecapCover;
}

export interface RecapPeriods {
  all?: RecapPeriod;
  /** Newest first. */
  years: RecapPeriod[];
  months: RecapMonth[];
}

export const recapApi = {
  periods: () => getForText<RecapPeriods>("/recap/periods"),
  story: (period: string) => getForText<Recap>(`/recap/${period}`),
};
