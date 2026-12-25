import Axios from "axios";

import { isolateAll } from "../bidi";
import { AdminAccount } from "../redux/modules/admin/reducer";
import {
  ImporterState,
  ImporterStateType,
} from "../redux/modules/import/types";
import { Playlist, PlaylistContext } from "../redux/modules/playlist/types";
import { SpotifyConnection, User } from "../redux/modules/user/types";
import {
  Album,
  Artist,
  CollaborativeMode,
  DateId,
  GlobalPreferences,
  SpotifyImage,
  SpotifyMe,
  Timesplit,
  Track,
  TrackInfoWithFullArtistAlbum,
  TrackWithAlbum,
  TrackWithFullArtistAlbum,
  AlbumWithFullArtist,
} from "../types";

const axios = Axios.create({
  baseURL: (window as any as { API_ENDPOINT: string }).API_ENDPOINT,
  withCredentials: true,
});

axios.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response && error.response.status === 401) {
      window.location.pathname = "/login";
    }
    return Promise.reject(error);
  },
);

type Params = Record<string, any>;

// The requests of a feature are in their own file next to this one. They use
// these functions, so that guests with a public link can load the data.

export const get = <T>(url: string, params: Params = {}) =>
  axios.get<T>(url, { params: { ...params, token: api.publicToken } });

/** Like `get`, for texts that put names of songs and artists in a sentence. */
export const getForText = async <T extends object>(
  url: string,
  params?: Params,
) => {
  const response = await get<T>(url, params);
  return { ...response, data: isolateAll(response.data) };
};

export const post = <T>(url: string, params: Params = {}) =>
  axios.post<T>(url, params, { params: { token: api.publicToken } });

export const put = <T>(url: string, params: Params = {}) =>
  axios.put<T>(url, params, { params: { token: api.publicToken } });

export const del = <T>(url: string, params: Params = {}) =>
  axios.delete<T>(url, { params: { ...params, token: api.publicToken } });

export type Metric = User["settings"]["metricUsed"];

export interface PlaySums {
  count: number;
  duration_ms: number;
}

/** When the user played one artist, album or song, over the whole time. */
export interface Listening {
  total: PlaySums & { songs: number };
  months: (PlaySums & { _id: { year: number; month: number } })[];
  /** Weekdays from 1 (Monday) to 7, hours from 0 to 23. */
  hours: (PlaySums & { _id: { weekday: number; hour: number } })[];
  first: TrackInfoWithFullArtistAlbum;
  recent: TrackInfoWithFullArtistAlbum[];
}

export type MostListenedSong = PlaySums & { track: TrackWithAlbum };
export type MostListenedAlbum = PlaySums & { album: Album };

export type ArtistStats = Listening & {
  artist: Artist;
  mostListened: MostListenedSong[];
  albumMostListened: MostListenedAlbum[];
};

export type AlbumStats = Listening & {
  album: Album;
  artists: Artist[];
  tracks: MostListenedSong[];
};

export type SongStats = Listening & {
  track: Track;
  artist?: Artist;
  album?: Album;
};

export interface Rank {
  rank: number;
  /** How many artists, albums or songs the ranking has. */
  total: number;
  neighbours: {
    id: string;
    name: string;
    images: SpotifyImage[];
    rank: number;
    count: number;
  }[];
}

interface TopItem extends PlaySums {
  total_count: number;
  total_duration_ms: number;
  /** Number of different songs. */
  differents: number;
}

export type TopSong = TopItem & { track: Track; album: Album; artist: Artist };
export type TopArtist = TopItem & { artist: Artist };
export type TopAlbum = TopItem & { album: Album; artist: Artist };

export interface TopParams {
  start: Date;
  end: Date;
  nb: number;
  offset: number;
  /** Without a value, the setting of the user decides. */
  metric?: Metric;
}

/** The most played items for each hour of the day. */
export type HourItems = {
  hour: number;
  total: number;
  items: { itemId: string; total: number }[];
  full_items: Record<
    string,
    { id: string; name: string; images?: SpotifyImage[] }
  >;
}[];

export interface ListeningSession {
  sessionLength: number;
  plays: { id: string; played_at: string; durationMs: number }[];
  songs: Record<
    string,
    {
      id: string;
      name: string;
      images?: SpotifyImage[];
      artist?: { id: string; name: string };
    }
  >;
}

export interface History {
  /** Newest first. `day` is like "2026-12-24". */
  plays: (TrackInfoWithFullArtistAlbum & { day: string })[];
  /** Totals of the whole days. */
  days: (PlaySums & { _id: string })[];
}

/** Values per user ID, for example `percent_<id>`. */
type PerUser = Record<string, number>;

interface CollaborativeParams {
  otherIds: string[];
  start: Date;
  end: Date;
  mode: CollaborativeMode;
}

type NeverListened = { code: "NEVER_LISTENED" };

export const api = {
  publicToken: null as string | null,

  version: () => get<{ update: boolean; version: string }>("/version"),
  logout: () => axios.post("/logout"),

  me: () =>
    get<
      | { status: true; user: User; connection?: SpotifyConnection }
      | { status: false }
    >("/me"),
  sme: () => get<SpotifyMe>("/oauth/spotify/me"),
  globalPreferences: () => get<GlobalPreferences>("/global/preferences"),
  rename: (newName: string) => put("/rename", { newName }),
  getAccounts: () => get<AdminAccount[]>("/accounts"),
  setAdmin: (id: string, status: boolean) => put(`/admin/${id}`, { status }),
  deleteUser: (id: string) => del(`/account/${id}`),
  setGlobalPreferences: (preferences: Partial<GlobalPreferences>) =>
    post<GlobalPreferences>("/global/preferences", preferences),
  setSetting: (settingName: keyof User["settings"], settingValue: any) =>
    axios.post("/settings", { [settingName]: settingValue }),
  generatePublicToken: () => post<string>("/generate-public-token"),
  deletePublicToken: () => post<string>("/delete-public-token"),

  play: (id: string) => axios.post("/spotify/play", { id }),
  search: (text: string) =>
    get<{
      artists: Artist[];
      tracks: TrackWithFullArtistAlbum[];
      albums: AlbumWithFullArtist[];
    }>(`/search/${encodeURIComponent(text)}`),

  getTracks: (start: Date, end: Date, number: number, offset: number) =>
    get<TrackInfoWithFullArtistAlbum[]>("/spotify/gethistory", {
      number,
      offset,
      start,
      end,
    }),
  getHistory: (params: {
    start: Date;
    end: Date;
    offset: number;
    number: number;
    timezone: string;
  }) => get<History>("/spotify/history", params),

  mostListenedArtist: (start: Date, end: Date, timeSplit: Timesplit) =>
    get<{ _id: DateId | null; artists: Artist[]; counts: number[] }[]>(
      "/spotify/most_listened_artist",
      { start, end, timeSplit },
    ),
  songsPer: (start: Date, end: Date, timeSplit: Timesplit) =>
    get<{ count: number; _id: DateId | null; differents: number }[]>(
      "/spotify/songs_per",
      { start, end, timeSplit },
    ),
  timePer: (start: Date, end: Date, timeSplit: Timesplit) =>
    get<{ count: number; _id: DateId | null }[]>("/spotify/time_per", {
      start,
      end,
      timeSplit,
    }),
  featRatio: (start: Date, end: Date, timeSplit: Timesplit) =>
    get<
      {
        /** Plays of songs with one artist. */
        1: number;
        average: number;
        count: number;
        _id: DateId | null;
      }[]
    >("/spotify/feat_ratio", { start, end, timeSplit }),
  albumDateRatio: (start: Date, end: Date, timeSplit: Timesplit) =>
    get<{ count: number; totalYear: number; _id: DateId | null }[]>(
      "/spotify/album_date_ratio",
      { start, end, timeSplit },
    ),
  differentArtistsPer: (start: Date, end: Date, timeSplit: Timesplit) =>
    get<{ differents: number; _id: DateId | null }[]>(
      "/spotify/different_artists_per",
      { start, end, timeSplit },
    ),
  timePerHourOfDay: (start: Date, end: Date) =>
    get<
      {
        // _id is the hour of the day
        _id: number;
        count: number;
      }[]
    >("/spotify/time_per_hour_of_day", { start, end }),
  getBestSongsOfHour: (start: Date, end: Date) =>
    get<HourItems>("/spotify/top/hour-repartition/songs", { start, end }),
  getBestAlbumsOfHour: (start: Date, end: Date) =>
    get<HourItems>("/spotify/top/hour-repartition/albums", { start, end }),
  getBestArtistsOfHour: (start: Date, end: Date) =>
    get<HourItems>("/spotify/top/hour-repartition/artists", { start, end }),
  getLongestSessions: (start: Date, end: Date) =>
    get<ListeningSession[]>("/spotify/top/sessions", { start, end }),

  getBestSongs: (params: TopParams) =>
    get<TopSong[]>("/spotify/top/songs", params),
  getBestArtists: (params: TopParams) =>
    get<TopArtist[]>("/spotify/top/artists", params),
  getBestAlbums: (params: TopParams) =>
    get<TopAlbum[]>("/spotify/top/albums", params),
  /** Places in the ranking of a time range. Items without plays are missing. */
  getRanks: ({
    ids,
    ...params
  }: {
    type: "track" | "artist" | "album";
    ids: string[];
    start: Date;
    end: Date;
    metric?: Metric;
  }) =>
    get<{ total: number; ranks: Record<string, number> }>(
      "/spotify/top/ranks",
      { ...params, ids: ids.join(",") },
    ),

  getArtists: (ids: string[]) => get<Artist[]>(`/artist/${ids.join(",")}`),
  getArtistStats: (id: string) =>
    get<ArtistStats | NeverListened>(`/artist/${id}/stats`),
  getArtistRank: (id: string) => get<Rank>(`/artist/${id}/rank`),
  blacklistArtist: (artistId: string) => post(`/artist/blacklist/${artistId}`),
  unblacklistArtist: (artistId: string) =>
    post(`/artist/unblacklist/${artistId}`),
  getAlbumStats: (id: string) =>
    get<AlbumStats | NeverListened>(`/album/${id}/stats`),
  getAlbumRank: (id: string) => get<Rank>(`/album/${id}/rank`),
  getTrackStats: (id: string) =>
    get<SongStats | NeverListened>(`/track/${id}/stats`),
  getTrackRank: (id: string) => get<Rank>(`/track/${id}/rank`),

  collaborativeBestSongs: (params: CollaborativeParams) =>
    get<({ track: Track; album: Album; artist: Artist } & PerUser)[]>(
      "/spotify/collaborative/top/songs",
      params,
    ),
  collaborativeBestAlbums: (params: CollaborativeParams) =>
    get<({ album: Album; artist: Artist } & PerUser)[]>(
      "/spotify/collaborative/top/albums",
      params,
    ),
  collaborativeBestArtists: (params: CollaborativeParams) =>
    get<({ artist: Artist } & PerUser)[]>(
      "/spotify/collaborative/top/artists",
      params,
    ),

  getPlaylists: () => get<Playlist[]>("/spotify/playlists"),
  addToPlaylist: (
    id: string | undefined,
    name: string | undefined,
    context: PlaylistContext,
  ) => post("/spotify/playlist/create", { playlistId: id, name, ...context }),

  getImports: () => get<ImporterState[]>("/imports"),
  doImport: (
    type: ImporterStateType,
    files: File[],
    onUploadProgress?: (fraction: number) => void,
    signal?: AbortSignal,
  ) => {
    const formData = new FormData();
    files.forEach((file) => {
      formData.append("imports", file);
    });
    return axios.post(`/import/${type}`, formData, {
      headers: { "Content-Type": "multipart/form-data" },
      signal,
      onUploadProgress: (event) => {
        if (event.total) {
          onUploadProgress?.(event.loaded / event.total);
        }
      },
    });
  },
  getImportRateLimit: () =>
    get<{ rateLimitedUntil: string | null }>("/import/rate-limit"),
  retryImport: (existingStateId: string) =>
    post("/import/retry", { existingStateId }),
  cleanupImport: (id: string) => del(`/import/clean/${id}`),
};
