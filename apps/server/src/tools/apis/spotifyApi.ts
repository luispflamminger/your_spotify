import { Types } from "mongoose";

import { getUserFromField, storeInUser } from "../../database";
import { SpotifyAlbum } from "../../database/schemas/album";
import { SpotifyArtist } from "../../database/schemas/artist";
import { SpotifyTrack } from "../../database/schemas/track";
import { logger } from "../logger";
import { chunk } from "../misc";
import { spotifyProvider } from "../oauth/Provider";
import { HttpClientRequestConfig, HttpError } from "./queueHttpClient";

// Maximum number of IDs per request of the Spotify "Get Several" endpoints.
const MAX_IDS_PER_REQUEST = { tracks: 50, albums: 20, artists: 50 } as const;

type SeveralResource = keyof typeof MAX_IDS_PER_REQUEST;

export type SpotifyRequestConfig = Pick<
  HttpClientRequestConfig,
  "retry429MaxAttempts" | "waitForQuota"
>;

export interface SpotifyMe {
  id: string;
  display_name: string;
}

export interface SpotifyPlaylist {
  id: string;
  uri: string;
  name: string;
  description: string | null;
  images: { url: string; width: number | null; height: number | null }[] | null;
  owner: { id: string; display_name?: string };
  collaborative: boolean;
  public: boolean | null;
  snapshot_id: string;
  items?: { total: number };
}

export interface SavedTrack {
  added_at: string;
  track: SpotifyTrack;
}

export interface SavedAlbum {
  added_at: string;
  /** Has the first 50 tracks of the album. */
  album: Omit<SpotifyAlbum, "tracks"> & {
    tracks?: { items: Omit<SpotifyTrack, "album">[] };
  };
}

export interface PlaylistItem {
  added_at: string | null;
  /** Null for removed tracks. Can be a local file or a podcast episode. */
  item: SpotifyTrack | null;
}

interface Page<T> {
  items: T[];
  next: string | null;
  total: number;
}

// Maximum number of URIs per request of the /me/library endpoints.
export const MAX_LIBRARY_URIS = 40;
const MAX_PLAYLIST_ITEMS = 100;
const SEARCH_LIMIT = 10;
const MAX_ALBUM_SEARCH = 60;

export class SpotifyAPI {
  constructor(private readonly userId: string) {}

  /** Returns a valid access token and refreshes it first if needed. */
  private async getAccessToken() {
    const user = await getUserFromField(
      "_id",
      new Types.ObjectId(this.userId),
      true,
    );
    let access: string | null | undefined = user?.accessToken;
    if (!user) {
      throw new Error("User not found");
    }
    if (!user.spotifyId) {
      throw new Error("User has no spotify id");
    }
    // Refresh the token if it expires in less than two minutes (1000ms * 120)
    if (Date.now() > user.expiresIn - 1000 * 120) {
      const token = user.refreshToken;
      if (!token) {
        throw new Error("User has no refresh token");
      }
      const infos = await spotifyProvider.refresh(token);

      await storeInUser("_id", user._id, infos);
      logger.info(`Refreshed token for ${user.username}`);
      access = infos.accessToken;
    }
    if (!access) {
      throw new Error("Could not get any access token");
    }
    return access;
  }

  private async checkToken() {
    return spotifyProvider.getHttpClient(await this.getAccessToken(), () =>
      this.getAccessToken(),
    );
  }

  public async raw(url: string) {
    const client = await this.checkToken();
    return client.get(url);
  }

  public async playTrack(trackUri: string) {
    const client = await this.checkToken();
    return client.put("/me/player/play", { data: { uris: [trackUri] } });
  }

  public async me() {
    const client = await this.checkToken();
    const res = await client.get("/me", { priority: "high" });
    return res.data as SpotifyMe;
  }

  /**
   * Yields the pages of a Spotify list. Spotify returns at most 50 items per
   * page. Stop reading the generator to save requests, for example when the
   * rest of the list is known.
   */
  private async *pages<T>(
    path: string,
    wrapper?: string,
    config?: SpotifyRequestConfig,
  ) {
    let nextUrl: string | null = path;
    while (nextUrl) {
      const client = await this.checkToken();
      const res = await client.get(nextUrl, config);
      const page: Page<T> = wrapper ? res.data[wrapper] : res.data;
      yield page;
      nextUrl = page.next;
    }
  }

  private async allPages<T>(
    path: string,
    wrapper?: string,
    config?: SpotifyRequestConfig,
  ) {
    const items: T[] = [];
    for await (const page of this.pages<T>(path, wrapper, config)) {
      items.push(...page.items);
    }
    return items;
  }

  /** Liked songs, newest first. */
  public savedTracksPages(config?: SpotifyRequestConfig) {
    return this.pages<SavedTrack>("/me/tracks?limit=50", undefined, config);
  }

  /** Saved albums, newest first. */
  public savedAlbumsPages(config?: SpotifyRequestConfig) {
    return this.pages<SavedAlbum>("/me/albums?limit=50", undefined, config);
  }

  public followedArtists(config?: SpotifyRequestConfig) {
    return this.allPages<SpotifyArtist>(
      "/me/following?type=artist&limit=50",
      "artists",
      config,
    );
  }

  public async playlists(config?: SpotifyRequestConfig) {
    // Spotify can return null for a playlist that it cannot load.
    const playlists = await this.allPages<SpotifyPlaylist | null>(
      "/me/playlists?limit=50",
      undefined,
      config,
    );
    return playlists.filter((playlist) => playlist !== null);
  }

  public playlistItems(id: string, config?: SpotifyRequestConfig) {
    return this.allPages<PlaylistItem>(
      `/playlists/${id}/items?limit=50`,
      undefined,
      config,
    );
  }

  /** Returns those of `uris` that are in the user's library now. */
  public async findInLibrary(uris: string[], config?: SpotifyRequestConfig) {
    const found = new Set<string>();
    for (const part of chunk(uris, MAX_LIBRARY_URIS)) {
      const client = await this.checkToken();
      const { data } = await client.get<boolean[]>("/me/library/contains", {
        ...config,
        params: { uris: part.join(",") },
      });
      part.filter((_, i) => data[i]).forEach((uri) => found.add(uri));
    }
    return found;
  }

  /** Likes tracks, saves albums and follows artists, by their URIs. */
  public async addToLibrary(uris: string[], config?: SpotifyRequestConfig) {
    for (const part of chunk(uris, MAX_LIBRARY_URIS)) {
      const client = await this.checkToken();
      await client.put("/me/library", {
        ...config,
        params: { uris: part.join(",") },
      });
    }
  }

  public async removeFromLibrary(
    uris: string[],
    config?: SpotifyRequestConfig,
  ) {
    for (const part of chunk(uris, MAX_LIBRARY_URIS)) {
      const client = await this.checkToken();
      await client.delete("/me/library", {
        ...config,
        params: { uris: part.join(",") },
      });
    }
  }

  /** Undefined when the playlist does not exist. */
  public async playlist(id: string, config?: SpotifyRequestConfig) {
    try {
      const client = await this.checkToken();
      const { data } = await client.get<SpotifyPlaylist>(
        `/playlists/${id}`,
        config,
      );
      return data;
    } catch (e) {
      if (e instanceof HttpError && e.status === 404) {
        return undefined;
      }
      throw e;
    }
  }

  private async handleAddIdsToPlaylist(
    id: string,
    ids: string[],
    config?: SpotifyRequestConfig,
  ) {
    for (const part of chunk(ids, MAX_PLAYLIST_ITEMS)) {
      const client = await this.checkToken();
      await client.post(`/playlists/${id}/items`, {
        ...config,
        data: { uris: part.map((trackId) => `spotify:track:${trackId}`) },
      });
    }
  }

  public async addToPlaylist(
    id: string,
    ids: string[],
    config?: SpotifyRequestConfig,
  ) {
    await this.checkToken();
    return this.handleAddIdsToPlaylist(id, ids, config);
  }

  public async createPlaylist(
    name: string,
    ids: string[],
    options: { description?: string; public?: boolean } = {},
    config?: SpotifyRequestConfig,
  ) {
    const client = await this.checkToken();
    const { data } = await client.post<SpotifyPlaylist>(`/me/playlists`, {
      ...config,
      data: {
        name,
        public: options.public ?? true,
        collaborative: false,
        description: options.description ?? "",
      },
    });
    await this.handleAddIdsToPlaylist(data.id, ids, config);
    return data;
  }

  public async removeFromPlaylist(
    id: string,
    trackIds: string[],
    config?: SpotifyRequestConfig,
  ) {
    for (const part of chunk(trackIds, MAX_PLAYLIST_ITEMS)) {
      const client = await this.checkToken();
      await client.delete(`/playlists/${id}/items`, {
        ...config,
        data: {
          items: part.map((trackId) => ({ uri: `spotify:track:${trackId}` })),
        },
      });
    }
  }

  /** Replaces all items of the playlist. */
  public async replacePlaylistItems(id: string, trackIds: string[]) {
    const [first = [], ...rest] = chunk(trackIds, MAX_PLAYLIST_ITEMS);
    const client = await this.checkToken();
    await client.put(`/playlists/${id}/items`, {
      data: { uris: first.map((trackId) => `spotify:track:${trackId}`) },
    });
    await this.handleAddIdsToPlaylist(id, rest.flat());
  }

  public async updatePlaylistDetails(
    id: string,
    details: { name?: string; description?: string; public?: boolean },
  ) {
    const client = await this.checkToken();
    await client.put(`/playlists/${id}`, { data: details });
  }

  /**
   * Gets items from a Spotify "Get Several" endpoint, for example
   * `/tracks?ids=...`, in as few requests as the endpoint allows.
   *
   * Returns one entry per ID, in the same order. An entry is undefined only
   * when Spotify does not know the item. Request errors, for example a
   * used-up quota (HTTP 429), are thrown, so that callers do not take a
   * failed request for a missing item.
   */
  private async getSeveral<T>(
    resource: SeveralResource,
    spotifyIds: string[],
    config?: SpotifyRequestConfig,
  ) {
    const items: (T | undefined)[] = [];
    for (const ids of chunk(spotifyIds, MAX_IDS_PER_REQUEST[resource])) {
      // Get the token for each request: an earlier chunk can wait hours for
      // the quota, and the access token expires after one hour.
      const client = await this.checkToken();
      const res = await client.get<Record<SeveralResource, (T | null)[]>>(
        `/${resource}`,
        { ...config, params: { ids: ids.join(",") } },
      );
      items.push(...res.data[resource].map((item) => item ?? undefined));
    }
    return items;
  }

  async getTracks(spotifyIds: string[], config?: SpotifyRequestConfig) {
    return this.getSeveral<SpotifyTrack>("tracks", spotifyIds, config);
  }

  async getAlbums(spotifyIds: string[], config?: SpotifyRequestConfig) {
    return this.getSeveral<SpotifyAlbum>("albums", spotifyIds, config);
  }

  async getArtists(spotifyIds: string[], config?: SpotifyRequestConfig) {
    return this.getSeveral<SpotifyArtist>("artists", spotifyIds, config);
  }

  /** Finds a recording by its international code. */
  public async searchByIsrc(isrc: string, config?: SpotifyRequestConfig) {
    const client = await this.checkToken();
    const { data } = await client.get<{ tracks: { items: SpotifyTrack[] } }>(
      "/search",
      { ...config, params: { q: `isrc:${isrc}`, type: "track", limit: "1" } },
    );
    return data.tracks.items[0];
  }

  public async search(track: string, artist: string) {
    try {
      const client = await this.checkToken();
      const limitedTrack = track.slice(0, 100);
      const limitedArtist = artist.slice(0, 100);
      const res = await client.get(
        `/search?q=track:${encodeURIComponent(
          limitedTrack,
        )}+artist:${encodeURIComponent(limitedArtist)}&type=track&limit=10`,
      );
      return res.data.tracks.items[0] as SpotifyTrack;
    } catch (e) {
      if (e instanceof HttpError) {
        if (e.status === 404) {
          return undefined;
        }
      }
      throw e;
    }
  }

  /** Albums, EPs and singles by title and artist. */
  public async searchAlbums(
    title: string,
    artist: string,
    config?: SpotifyRequestConfig,
  ) {
    const client = await this.checkToken();
    const { data } = await client.get<{
      albums: { items: (SpotifyAlbum | null)[] };
    }>("/search", {
      ...config,
      params: {
        q: `album:${title.slice(0, 100)} artist:${artist.slice(0, 100)}`,
        type: "album",
        limit: "10",
      },
    });
    return data.albums.items.filter((album) => album !== null);
  }

  /**
   * The IDs of the tracks on an album, in order. Uses the search, because the
   * lookup of an album counts towards the small daily quota.
   */
  public async searchAlbumTracks(
    album: { id: string; name: string; artist: string; totalTracks: number },
    config?: SpotifyRequestConfig,
  ) {
    const tracks = new Map<string, SpotifyTrack>();
    for (let offset = 0; offset < MAX_ALBUM_SEARCH; offset += SEARCH_LIMIT) {
      const client = await this.checkToken();
      const { data } = await client.get<{
        tracks: { items: (SpotifyTrack | null)[] };
      }>("/search", {
        ...config,
        params: {
          q: `album:${album.name.slice(0, 100)} artist:${album.artist.slice(0, 100)}`,
          type: "track",
          limit: String(SEARCH_LIMIT),
          offset: String(offset),
        },
      });
      for (const track of data.tracks.items) {
        if (track?.album?.id === album.id) {
          tracks.set(track.id, track);
        }
      }
      if (
        tracks.size >= album.totalTracks ||
        data.tracks.items.length < SEARCH_LIMIT
      ) {
        break;
      }
    }
    return [...tracks.values()]
      .sort(
        (a, b) =>
          a.disc_number - b.disc_number || a.track_number - b.track_number,
      )
      .map(({ id }) => id);
  }
}
