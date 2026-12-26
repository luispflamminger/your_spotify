import { get, post, put } from "./api";

export type LibraryList = "tracks" | "albums" | "artists" | "playlists";

export interface LibraryStatus {
  /** The user must sign in to Spotify again to grant new permissions. */
  needsReconnect: boolean;
  missingScopes: string[];
  /** The library was read completely at least once. */
  ready: boolean;
  syncing: boolean;
  /** What the server reads at the moment. */
  reading?: {
    list: LibraryList;
    done: number;
    /** Unset until Spotify said how many there are. */
    total?: number;
    secondsLeft?: number;
  };
  /** Parts of the library that were read completely. */
  complete: LibraryList[];
  syncedAt?: string;
  /** Parts of the library whose last read failed. */
  failed: LibraryList[];
}

interface NamedEntity {
  id: string;
  name: string;
}

export interface LibrarySong extends NamedEntity {
  artists: NamedEntity[];
  albumId: string;
  image?: string;
  addedAt: string;
  plays: number;
  lastPlayedAt?: string;
}

export interface LibraryOverview {
  counts: {
    tracks: number;
    albums: number;
    artists: number;
    playlists: number;
    ownPlaylists: number;
  };
  /** From the first like until now. `month` is "YYYY-MM". */
  likesByMonth: { month: string; count: number }[];
  /** Shares from 0 to 1. Null without plays. */
  listeningInLibrary: { allTime: number | null; lastYear: number | null };
  withoutPlaylist: number;
  neverPlayedSince: { count: number; tracks: LibrarySong[] };
  oldestLikes: LibrarySong[];
  mostLikedArtists: (NamedEntity & { count: number; image?: string })[];
}

export interface PlaylistHealth extends NamedEntity {
  image?: string;
  own: boolean;
  collaborative: boolean;
  total: number;
  duplicates: number;
  liked: number;
  lastAddedAt?: string;
  lastPlayedAt?: string;
  playsOfYear: number;
  mostSimilar?: NamedEntity & { shared: number; share: number };
}

export interface PlaylistsHealth {
  playlists: PlaylistHealth[];
  /** Number of playlists whose songs Spotify does not give. */
  unknown: number;
  withoutPlaylist: number;
}

export interface AlbumProgress extends NamedEntity {
  image?: string;
  releaseDate?: string;
  artists: NamedEntity[];
  totalTracks: number;
  liked: number;
  heard: number;
  plays: number;
  lastPlayedAt?: string;
  reason: string;
}

export interface AlbumForYou extends AlbumProgress {
  /** 0 to 100. */
  score: number;
  /** The parts of the score, each from 0 to 1. */
  parts: Record<"liked" | "plays" | "unheard" | "artist" | "recent", number>;
}

export type RuleId =
  | "follow-album-artists"
  | "follow-liked-artists"
  | "save-liked-albums"
  | "like-played-songs"
  | "remove-duplicates"
  | "unfollow-forgotten";
export type RuleMode = "off" | "suggest" | "auto";
export type RuleSettings = Record<string, number | boolean>;

export interface LibraryEntry extends NamedEntity {
  kind: "track" | "album" | "artist";
  image?: string;
}

export interface CareRule {
  id: RuleId;
  mode: RuleMode;
  settings: RuleSettings;
  action: "add" | "remove";
  /** The rule has no automatic mode. */
  manualOnly: boolean;
}

export interface CareRuleOverview extends CareRule {
  open: number;
  hidden: number;
  /** The first suggestions, for their images. */
  sample: LibraryEntry[];
}

export interface SongVersion extends NamedEntity {
  album: string;
  albumType: string;
  image?: string;
  releaseDate?: string;
  durationMs: number;
  addedAt: string;
  plays: number;
}

export interface Suggestion {
  key: string;
  entry: LibraryEntry;
  subtitle?: string;
  reason: string;
  /** Releases of a song that is liked twice. The one to keep is `entry`. */
  versions?: SongVersion[];
}

export interface Suggestions {
  suggestions: Suggestion[];
  /** Number of dismissed suggestions. */
  hidden: number;
}

export interface ChangeResult {
  changed: LibraryEntry[];
  unchanged: LibraryEntry[];
  failed: LibraryEntry[];
  error?:
    | "permission"
    | "connection"
    | "rate-limit"
    | "read-only"
    | "unavailable";
  /** The entry in the activity feed, which can undo the change. */
  activityId?: string;
}

export const libraryApi = {
  status: () => get<LibraryStatus>("/library/status"),
  /** Starts to read the library. `status` tells when it is done. */
  sync: () => post("/library/sync"),
  overview: () => get<LibraryOverview>("/library/overview"),
  playlists: () => get<PlaylistsHealth>("/library/playlists"),
  albums: () =>
    get<{ forYou: AlbumForYou[]; unfinished: AlbumProgress[] }>(
      "/library/albums",
    ),
  saveAlbums: (ids: string[]) =>
    post<ChangeResult>("/library/albums/save", { ids }),
  dismissAlbums: (ids: string[]) => post("/library/albums/dismiss", { ids }),
  restoreAlbums: (ids: string[]) => post("/library/albums/restore", { ids }),
  care: () => get<{ rules: CareRuleOverview[] }>("/library/care"),
  /** What the rule finds with these settings. Does not store them. */
  suggestions: (rule: RuleId, settings: RuleSettings) =>
    post<Suggestions>(`/library/care/${rule}/preview`, { settings }),
  updateRule: (
    rule: RuleId,
    changes: { mode?: RuleMode; settings?: RuleSettings },
  ) => put<CareRule>(`/library/care/${rule}`, changes),
  accept: (rule: RuleId, keys: string[], keep: Record<string, string>) =>
    post<ChangeResult>(`/library/care/${rule}/accept`, { keys, keep }),
  dismiss: (rule: RuleId, keys: string[]) =>
    post(`/library/care/${rule}/dismiss`, { keys }),
  /** Shows dismissed suggestions again: the given or all ones. */
  restore: (rule: RuleId, keys?: string[]) =>
    post(`/library/care/${rule}/restore`, { keys }),
};
