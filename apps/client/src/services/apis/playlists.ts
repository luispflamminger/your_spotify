import { del, get, post, put } from "./api";

export interface PlaylistTrack {
  id: string;
  name: string;
  durationMs: number;
  artists: { id: string; name: string }[];
  album: { id: string; name: string; image?: string; releaseDate?: string };
}

export interface MixDefinition {
  seeds: { type: "track" | "artist"; id: string }[];
  length: number;
  /** 0 has only songs that the user knows well, 1 mostly unknown ones. */
  novelty: number;
  avoidDays: number;
  maxPerArtist: number;
  /** Another number gives another mix from the same seeds. */
  variation: number;
}

export type Season = "spring" | "summer" | "autumn" | "winter";
export type RuleSort =
  | "best"
  | "most-played"
  | "newest-likes"
  | "longest-unheard"
  | "shuffle";

export interface RulesDefinition {
  source: "liked" | "all";
  genres: string[];
  releasedFrom?: number;
  releasedTo?: number;
  minPlays?: number;
  maxPlays?: number;
  notPlayedForDays?: number;
  playedInDays?: number;
  /** "YYYY-MM-DD" */
  likedFrom?: string;
  likedTo?: string;
  listened?: {
    seasons?: Season[];
    years?: number[];
    hours?: { from: number; to: number };
    weekdays?: "weekend" | "working-days";
  };
  sort: RuleSort;
  limit: number;
  maxPerArtist?: number;
}

export type SmartPlaylistInput =
  | { kind: "mix"; name: string; definition: MixDefinition }
  | { kind: "genre" | "rules"; name: string; definition: RulesDefinition };

export interface PreviewSong {
  track: PlaylistTrack;
  reason: string;
  /** The user has not played or liked the song before. */
  isNew: boolean;
}

export interface Preview {
  /** All songs that match, also those over the limit. */
  total: number;
  songs: PreviewSong[];
}

interface SmartPlaylistState {
  id: string;
  autoUpdate: boolean;
  spotifyId?: string;
  /** The playlist was deleted in Spotify. */
  detached: boolean;
  refreshedAt?: string;
  lastChange?: { added: number; removed: number };
  lastError?: string;
}

export type SmartPlaylist = SmartPlaylistInput &
  SmartPlaylistState & { songs: number; images: string[] };

export type SmartPlaylistDetails = SmartPlaylistInput &
  SmartPlaylistState & { songs: PreviewSong[]; excluded: number };

export interface Created {
  id: string;
  spotifyId: string;
  added: number;
  failed: number;
  error?: string;
}

export interface Seeds {
  songs: PlaylistTrack[];
  artists: { id: string; name: string; image?: string }[];
}

export interface GenreSuggestion {
  name: string;
  definition: RulesDefinition;
  total: number;
  images: string[];
}

export interface GenreOption {
  genre: string;
  label: string;
  family: string;
}

export interface InboxTarget {
  playlistId: string;
  /** From 0 to 1: how sure the app is. */
  confidence: number;
  reasons: string[];
}

export interface InboxItem {
  track: PlaylistTrack;
  likedAt: string;
  /** Liked just now, or an old song that is in no playlist. */
  origin: "new" | "backlog";
  targets: InboxTarget[];
}

export interface Inbox {
  items: InboxItem[];
  counts: { matched: number; unmatched: number; new: number };
}

export interface SortingResult {
  playlistId: string;
  added: string[];
  unchanged: string[];
  failed: string[];
  error?: string;
  activityId?: string;
}

export interface Proposal {
  name: string;
  tracks: PlaylistTrack[];
}

export type SortingMode = "off" | "suggest" | "auto";

export interface LearnedPlaylist {
  id: string;
  name: string;
  image?: string;
  status: "ready" | "few-songs" | "mixed";
  mode: SortingMode;
  songs: number;
  lastAddedAt?: string;
  /** Tests with hidden songs, for each confidence threshold. */
  accuracy: {
    threshold: number;
    suggested: number;
    right: number;
    hidden: number;
  }[];
  genres: { genre: string; label: string; family: string; share: number }[];
  artists: { id: string; name: string; songs: number }[];
  years: { year: number; songs: number }[];
  /** Genres that the name mentions. */
  nameGenres: string[];
  learnedAt: string;
}

export interface SortingSettings {
  suggestFrom: number;
  addFrom: number;
}

export interface Sorting {
  settings: SortingSettings;
  updating: boolean;
  /** How many playlists the app can learn. */
  learnable: number;
  playlists: LearnedPlaylist[];
}

interface BuildOptions {
  excluded: string[];
  /** Look for songs that the user does not know. Takes some seconds. */
  discover: boolean;
}

const BASE = "/smart-playlists";

export const playlistsApi = {
  list: () => get<SmartPlaylist[]>(BASE),
  one: (id: string) => get<SmartPlaylistDetails>(`${BASE}/${id}`),
  preview: (playlist: SmartPlaylistInput, options: BuildOptions) =>
    post<Preview>(`${BASE}/preview`, { playlist, ...options }),
  create: (
    playlist: SmartPlaylistInput,
    options: BuildOptions & { autoUpdate: boolean },
  ) => post<Created>(BASE, { playlist, ...options }),
  setAutoUpdate: (id: string, autoUpdate: boolean) =>
    put(`${BASE}/${id}`, { autoUpdate }),
  refresh: (id: string) =>
    post<{
      added: number;
      removed: number;
      /** No song matches any more, so nothing changed. */
      kept?: boolean;
      error?: string;
    }>(`${BASE}/${id}/refresh`),
  /** The playlist stays in Spotify. */
  forget: (id: string) => del(`${BASE}/${id}`),
  seeds: (query: string) => get<Seeds>(`${BASE}/seeds`, { query }),
  genres: () =>
    get<{ suggestions: GenreSuggestion[]; all: GenreOption[] }>(
      `${BASE}/genres`,
    ),

  inbox: (limit: number) => get<Inbox>(`${BASE}/inbox`, { limit }),
  accept: (items: { trackId: string; playlistIds: string[] }[]) =>
    post<{ results: SortingResult[] }>(`${BASE}/inbox/accept`, { items }),
  dismiss: (trackIds: string[]) => post(`${BASE}/inbox/dismiss`, { trackIds }),
  reopen: (trackIds: string[]) => post(`${BASE}/inbox/reopen`, { trackIds }),
  proposals: () => get<{ proposals: Proposal[] }>(`${BASE}/proposals`),
  createProposal: (name: string, trackIds: string[]) =>
    post<Omit<Created, "id">>(`${BASE}/proposals`, { name, trackIds }),

  sorting: () => get<Sorting>(`${BASE}/sorting`),
  learnAgain: () => post(`${BASE}/sorting/update`),
  updateSettings: (settings: Partial<SortingSettings>) =>
    put<SortingSettings>(`${BASE}/sorting/settings`, settings),
  examples: (id: string) =>
    get<{ typical: PlaylistTrack[]; unusual: PlaylistTrack[] }>(
      `${BASE}/sorting/${id}/examples`,
    ),
  setMode: (id: string, mode: SortingMode) =>
    put(`${BASE}/sorting/${id}`, { mode }),
};
