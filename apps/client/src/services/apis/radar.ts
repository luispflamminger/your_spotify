import { getApiEndpoint } from "../tools";
import { SpotifyImage } from "../types";
import { get, post, put } from "./api";
import { Progress } from "./progress";

export type EventMark = "interested" | "going" | "hidden";
export type ArtistChoice = "pinned" | "muted";

export interface ConcertChange {
  at: string;
  field: "date" | "time" | "venue" | "status";
  from?: string;
  to?: string;
}

export interface Concert {
  id: string;
  title: string;
  /** Local date (2026-10-24) and time (20:00) at the venue. */
  day: string;
  endDay?: string;
  time?: string;
  festival: boolean;
  venue?: string;
  city?: string;
  /** Only when it is not in the user's city. */
  distanceKm?: number;
  status: "scheduled" | "cancelled" | "postponed";
  /** The page of the event at JamBase. */
  url: string;
  tickets?: { seller: string; url: string };
  /** JamBase does not have the event any more. */
  unlisted: boolean;
  changes: ConcertChange[];
  firstSeenAt: string;
  /** The user's own artists first. */
  artists: { name: string; role: string; artistId?: string }[];
  images: SpotifyImage[];
  reasons: {
    kind: "watched" | "known" | "similar" | "genre" | "namesake";
    artist: string;
    artistId?: string;
    text: string;
  }[];
  mark?: EventMark;
}

/** JamBase, where all concerts come from. */
export interface ConcertSource {
  /** The server has an API key. */
  enabled: boolean;
  checkedAt?: string;
  failingSince?: string;
  /** No more requests this month. */
  limitReached: boolean;
}

export interface Place {
  city: string;
  country?: string;
  latitude: number;
  longitude: number;
  timeZone: string;
}

export interface ConcertsPage {
  /** Not set until the user chooses one. */
  place?: Place;
  radiusKm: number;
  source: ConcertSource;
  concerts: Concert[];
  suggestions: Concert[];
  /** The server still works out which artists to watch. */
  choosingArtists: boolean;
}

export interface Release {
  id: string;
  title: string;
  type: "album" | "ep" | "single" | "compilation";
  releaseDate: string;
  /** The release date is in the future. */
  announced: boolean;
  images: SpotifyImage[];
  tracks?: number;
  artists: { name: string; artistId?: string }[];
  /** The user's artist is only a guest on it. */
  isFeature: boolean;
  /** A deluxe or remastered version of an older release. */
  isNewEdition: boolean;
  reason: { artistId: string; artist: string; text: string };
  /** Opens the release at Spotify, or a search for it. */
  spotifyUrl: string;
  /** Known only when the release was found at Spotify. */
  spotifyId?: string;
  deezerUrl: string;
  listened: boolean;
  inLibrary: boolean;
  seen: boolean;
}

export interface ReleasesPage {
  releases: Release[];
  /** The watched artists that were checked at least once. */
  progress: Progress;
  checkedAt?: string;
  /** The server still works out which artists to watch. */
  choosingArtists: boolean;
  canSave: boolean;
  canAddToPlaylist: boolean;
}

export interface WatchedArtist {
  id: string;
  name: string;
  images: SpotifyImage[];
  score: number;
  reason: string;
  choice?: ArtistChoice;
  /** Without it, new releases of the artist cannot be found. */
  hasReleases: boolean;
}

export interface RadarSettings {
  place?: Place;
  radiusKm: number;
  /** 0: no festivals in other cities. */
  festivalRadiusKm: number;
  announceConcerts: boolean;
  remindTwoWeeksBefore: boolean;
  remindDayBefore: boolean;
  remindInterested: boolean;
  calendarHasAll: boolean;
  webhookUrl: string;
}

export interface SettingsPage {
  settings: RadarSettings;
  calendarUrl: string;
}

export type City = Place & { region: string };

export interface EditablePlaylist {
  id: string;
  name: string;
  image?: string;
  total: number;
}

export const radarApi = {
  concerts: () => get<ConcertsPage>("/radar/concerts"),
  markConcert: (id: string, mark: EventMark | null) =>
    put<void>(`/radar/events/${id}`, { mark }),

  releases: (days: number) => get<ReleasesPage>("/radar/releases", { days }),
  markReleases: (ids: string[], seen: boolean) =>
    post<void>("/radar/releases/seen", { ids, seen }),
  saveRelease: (id: string) =>
    post<{ saved: boolean }>(`/radar/releases/${id}/save`),
  addReleaseToPlaylist: (id: string, playlistId: string) =>
    post<{ added: number }>(`/radar/releases/${id}/playlist`, { playlistId }),
  playlists: () => get<EditablePlaylist[]>("/radar/playlists"),

  teaser: () =>
    get<{ concerts: Concert[]; releases: Release[] }>("/radar/teaser"),

  artists: () =>
    get<{ artists: WatchedArtist[]; choosingArtists: boolean }>(
      "/radar/artists",
    ),
  ofArtist: (id: string) =>
    get<{ concerts: Concert[]; releases: Release[] }>(
      `/radar/artist/${encodeURIComponent(id)}`,
    ),
  chooseArtist: (id: string, choice: ArtistChoice | null) =>
    put<void>(`/radar/artists/${encodeURIComponent(id)}`, { choice }),

  settings: () => get<SettingsPage>("/radar/settings"),
  changeSettings: (changes: Partial<RadarSettings>) =>
    put<SettingsPage>("/radar/settings", changes),
  renewCalendar: () => post<SettingsPage>("/radar/calendar/renew"),
  testWebhook: (url: string) => post<void>("/radar/webhook/test", { url }),
  cities: (q: string) => get<City[]>("/radar/cities", { q }),
};

/** A file with the concert, for a calendar program. */
export const getConcertCalendarUrl = (id: string) =>
  `${getApiEndpoint()}/radar/events/${id}/calendar`;
