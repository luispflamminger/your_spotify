/**
 * A small in-memory Spotify Web API. It has the endpoints that the server
 * uses, as they work since December 2026 for apps in the Personal tier.
 *
 * Tests use the class. For development without a Spotify account, run it as
 * a program:
 *
 *   node test/fakeSpotify.ts --port 8099 [--library library.json]
 *
 * This file must not import other local files, so that Node can run it
 * without a build.
 */
import { readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";

/* eslint-disable typescript/no-explicit-any */

interface FakePlaylist {
  meta: Record<string, any> & { id: string; name: string };
  items: { added_at: string; id: string }[];
}

interface Failure {
  method: string;
  path: RegExp;
  status: number;
  body: unknown;
  headers: Record<string, string>;
  times: number;
  after: number;
}

export interface LoggedCall {
  method: string;
  path: string;
  query: Record<string, string>;
  body: any;
}

const PAGE_LIMIT = 50;

const pad = (id: string) => id.padEnd(22, "x").slice(0, 22);

export class FakeSpotify {
  me = { id: "fake-user", display_name: "Fake User" };
  tracks = new Map<string, any>();
  albums = new Map<string, any>();
  artists = new Map<string, any>();
  // Newest first, as Spotify returns them.
  savedTracks: { added_at: string; id: string }[] = [];
  savedAlbums: { added_at: string; id: string }[] = [];
  followed: string[] = [];
  playlists = new Map<string, FakePlaylist>();
  recentlyPlayed: { played_at: string; id: string }[] = [];
  /** The next refresh token that a refresh or a sign-in gives. */
  refreshToken: string | undefined = "fake-refresh-token";
  /** Makes each refresh fail, for example with "invalid_grant". */
  refreshError: { status: number; error: string } | undefined;
  /** The grant types of all token requests, oldest first. */
  tokenRequests: string[] = [];
  /** All requests except token requests, oldest first. */
  calls: LoggedCall[] = [];

  private failures: Failure[] = [];
  private server: Server | undefined;
  private nextId = 1;

  reset() {
    this.me = { id: "fake-user", display_name: "Fake User" };
    for (const map of [this.tracks, this.albums, this.artists]) {
      map.clear();
    }
    this.playlists.clear();
    this.savedTracks = [];
    this.savedAlbums = [];
    this.followed = [];
    this.recentlyPlayed = [];
    this.calls = [];
    this.failures = [];
    this.refreshToken = "fake-refresh-token";
    this.refreshError = undefined;
    this.tokenRequests = [];
  }

  // ---- Test data ----

  artist(name: string, overrides: Record<string, any> = {}) {
    const id = overrides.id ?? pad(`ar${name.replace(/\W/g, "")}`);
    const artist = {
      id,
      name,
      type: "artist",
      uri: `spotify:artist:${id}`,
      href: `https://api.spotify.com/v1/artists/${id}`,
      external_urls: { spotify: `https://open.spotify.com/artist/${id}` },
      images: [],
      ...overrides,
    };
    this.artists.set(id, artist);
    return artist;
  }

  album(name: string, artists: any[], overrides: Record<string, any> = {}) {
    const id = overrides.id ?? pad(`al${name.replace(/\W/g, "")}`);
    const album = {
      id,
      name,
      album_type: "album",
      total_tracks: 10,
      type: "album",
      uri: `spotify:album:${id}`,
      href: `https://api.spotify.com/v1/albums/${id}`,
      external_urls: { spotify: `https://open.spotify.com/album/${id}` },
      images: [],
      release_date: "2020-01-01",
      release_date_precision: "day",
      artists,
      ...overrides,
    };
    this.albums.set(id, album);
    return album;
  }

  track(name: string, album: any, overrides: Record<string, any> = {}) {
    const id = overrides.id ?? pad(`tr${name.replace(/\W/g, "")}`);
    const track = {
      id,
      name,
      type: "track",
      uri: `spotify:track:${id}`,
      href: `https://api.spotify.com/v1/tracks/${id}`,
      external_urls: { spotify: `https://open.spotify.com/track/${id}` },
      external_ids: { isrc: `XX${id}` },
      duration_ms: 180_000,
      explicit: false,
      is_local: false,
      disc_number: 1,
      track_number: 1,
      artists: album.artists,
      album,
      ...overrides,
    };
    this.tracks.set(id, track);
    return track;
  }

  /**
   * Songs that Spotify has removed, as it returns them in the library, in
   * playlists and in the recently played songs: with an ID, but without most
   * of what a page shows.
   */
  removedTracks() {
    const artist = this.artist("", { id: pad("arRemoved"), name: null });
    const album = this.album("", [artist], {
      id: pad("alRemoved"),
      name: null,
    });
    const removed = (id: string, overrides: Record<string, any>) =>
      this.track("", album, { id: pad(id), name: null, ...overrides });
    return [
      removed("trNoName", {}),
      removed("trEmptyName", { name: "", artists: [] }),
      removed("trNoArtists", { artists: [], album: { ...album, artists: [] } }),
      removed("trNoAlbum", { album: null }),
      removed("trNothing", {
        album: null,
        artists: null,
        duration_ms: undefined,
        external_ids: undefined,
      }),
    ];
  }

  like(track: any, addedAt = new Date().toISOString()) {
    this.savedTracks.unshift({ added_at: addedAt, id: track.id });
  }

  saveAlbum(album: any, addedAt = new Date().toISOString()) {
    this.savedAlbums.unshift({ added_at: addedAt, id: album.id });
  }

  follow(artist: any) {
    this.followed.push(artist.id);
  }

  playlist(
    name: string,
    tracks: any[],
    overrides: Record<string, any> = {},
  ): FakePlaylist {
    const id = overrides.id ?? pad(`pl${name.replace(/\W/g, "")}`);
    const playlist: FakePlaylist = {
      meta: {
        id,
        name,
        description: "",
        type: "playlist",
        uri: `spotify:playlist:${id}`,
        images: [],
        owner: { id: this.me.id, display_name: this.me.display_name },
        collaborative: false,
        public: false,
        snapshot_id: this.snapshotId(),
        ...overrides,
      },
      items: tracks.map((track) => ({
        added_at: new Date().toISOString(),
        id: track.id,
      })),
    };
    this.playlists.set(id, playlist);
    return playlist;
  }

  /**
   * Makes the next matching requests fail. Lets `after` of them pass first,
   * for example to fail on the second page of a list.
   */
  failNext(
    method: string,
    path: RegExp,
    status: number,
    options: Partial<
      Pick<Failure, "body" | "headers" | "times" | "after">
    > = {},
  ) {
    this.failures.push({
      method,
      path,
      status,
      times: options.times ?? 1,
      after: options.after ?? 0,
      headers: options.headers ?? {},
      body: options.body ?? { error: { status, message: "Injected failure" } },
    });
  }

  /** The requests that changed something. */
  get writes() {
    return this.calls.filter((call) => call.method !== "GET");
  }

  /** Loads the result of a read of a real library, see DEVELOPMENT.md. */
  loadLibrary(library: any) {
    this.me = library.me;
    const addTrack = (track: any) => {
      if (!track?.id || track.type !== "track" || track.is_local) {
        return false;
      }
      this.tracks.set(track.id, track);
      this.albums.set(track.album.id, track.album);
      for (const artist of [...track.artists, ...track.album.artists]) {
        if (!this.artists.has(artist.id)) {
          this.artists.set(artist.id, { images: [], ...artist });
        }
      }
      return true;
    };
    for (const artist of [...library.artists, ...(library.top_long ?? [])]) {
      this.artists.set(artist.id, artist);
    }
    this.followed = library.artists.map((artist: any) => artist.id);
    this.savedTracks = library.tracks
      .filter((item: any) => addTrack(item.track))
      .map((item: any) => ({ added_at: item.added_at, id: item.track.id }));
    this.savedAlbums = library.albums.map((item: any) => {
      const { tracks, ...album } = item.album;
      this.albums.set(album.id, album);
      for (const track of tracks?.items ?? []) {
        addTrack({ ...track, album });
      }
      return { added_at: item.added_at, id: album.id };
    });
    for (const meta of library.playlists.filter(Boolean)) {
      const items = library.playlist_items[meta.id] ?? [];
      this.playlists.set(meta.id, {
        meta,
        items: items
          .filter((entry: any) => addTrack(entry.item ?? entry.track))
          .map((entry: any) => ({
            added_at: entry.added_at,
            id: (entry.item ?? entry.track).id,
          })),
      });
    }
  }

  // ---- Server ----

  async listen(port: number, host = "127.0.0.1") {
    this.server = createServer(async (request, response) => {
      const body = await this.readBody(request);
      const url = new URL(request.url!, `http://${request.headers.host}`);
      let result: { status: number; body?: unknown; headers?: object };
      try {
        result = this.handle(request.method!, url, body);
      } catch (e) {
        result = {
          status: 500,
          body: { error: { status: 500, message: String(e) } },
        };
      }
      response.writeHead(result.status, {
        "Content-Type": "application/json",
        ...result.headers,
      });
      response.end(
        result.body === undefined ? undefined : JSON.stringify(result.body),
      );
    });
    await new Promise<void>((resolve, reject) => {
      this.server!.once("error", reject);
      this.server!.listen(port, host, resolve);
    });
    return (this.server.address() as AddressInfo).port;
  }

  async close() {
    this.server?.closeAllConnections();
    await new Promise((resolve) => this.server?.close(resolve));
  }

  private async readBody(request: IncomingMessage) {
    const chunks: Buffer[] = [];
    for await (const part of request) {
      chunks.push(part as Buffer);
    }
    const text = Buffer.concat(chunks).toString();
    try {
      return text ? JSON.parse(text) : undefined;
    } catch {
      return text;
    }
  }

  private snapshotId() {
    this.nextId += 1;
    return `snapshot-${this.nextId}`;
  }

  private page(url: URL, items: unknown[], maxLimit = PAGE_LIMIT) {
    const limit = Math.min(
      Number(url.searchParams.get("limit") ?? 20),
      maxLimit,
    );
    const offset = Number(url.searchParams.get("offset") ?? 0);
    let next: string | null = null;
    if (offset + limit < items.length) {
      const nextUrl = new URL(url);
      nextUrl.searchParams.set("offset", String(offset + limit));
      next = nextUrl.toString();
    }
    return {
      href: url.toString(),
      items: items.slice(offset, offset + limit),
      limit,
      offset,
      next,
      previous: null,
      total: items.length,
    };
  }

  /** Lists of saved albums give the first tracks of each album too. */
  private albumWithTracks(id: string) {
    const items = [...this.tracks.values()]
      .filter((track) => track.album?.id === id)
      .map(({ album: _, external_ids: __, ...track }) => track);
    return {
      ...this.albums.get(id),
      tracks: { items: items.slice(0, PAGE_LIMIT), total: items.length },
    };
  }

  private playlistMeta({ meta, items }: FakePlaylist) {
    return { ...meta, items: { total: items.length } };
  }

  private changeLibrary(uris: string[], add: boolean) {
    for (const uri of uris) {
      const [, type, id] = uri.split(":") as [string, string, string];
      const added_at = new Date().toISOString();
      if (type === "artist") {
        this.followed = this.followed.filter((entry) => entry !== id);
        if (add) {
          this.followed.push(id);
        }
        continue;
      }
      if (type === "playlist") {
        if (!add) {
          this.playlists.delete(id);
        }
        continue;
      }
      const key = type === "album" ? "savedAlbums" : "savedTracks";
      this[key] = this[key].filter((entry) => entry.id !== id);
      if (add) {
        this[key].unshift({ added_at, id });
      }
    }
  }

  private isInLibrary(uri: string) {
    const [, type, id] = uri.split(":") as [string, string, string];
    switch (type) {
      case "artist":
        return this.followed.includes(id);
      case "album":
        return this.savedAlbums.some((entry) => entry.id === id);
      case "playlist":
        return this.playlists.has(id);
      default:
        return this.savedTracks.some((entry) => entry.id === id);
    }
  }

  private handle(
    method: string,
    url: URL,
    body: any,
  ): { status: number; body?: unknown; headers?: object } {
    if (url.pathname === "/api/token") {
      const grantType = url.searchParams.get("grant_type") ?? "";
      this.tokenRequests.push(grantType);
      if (this.refreshError && grantType === "refresh_token") {
        const { status, error } = this.refreshError;
        return { status, body: { error, error_description: "Injected" } };
      }
      return {
        status: 200,
        body: {
          access_token: "fake-access-token",
          refresh_token: this.refreshToken,
          expires_in: 3600,
          token_type: "Bearer",
          scope: "user-library-read user-library-modify",
        },
      };
    }

    const path = url.pathname.replace(/^\/v1/, "");
    const query = Object.fromEntries(url.searchParams);
    this.calls.push({ method, path, query, body });

    const failure = this.failures.find(
      (entry) => entry.method === method && entry.path.test(path),
    );
    if (failure && failure.after > 0) {
      failure.after -= 1;
    } else if (failure) {
      failure.times -= 1;
      this.failures = this.failures.filter((entry) => entry.times > 0);
      return failure;
    }

    const error = (status: number, message: string) => ({
      status,
      body: { error: { status, message } },
    });
    const uris = () => (query.uris ?? "").split(",").filter(Boolean);
    const ok = (value?: unknown) => ({ status: 200, body: value });
    const route = `${method} ${path}`;

    switch (route) {
      case "GET /me":
        return ok(this.me);
      case "GET /me/tracks":
        return ok(
          this.page(
            url,
            this.savedTracks.map(({ added_at, id }) => ({
              added_at,
              track: this.tracks.get(id),
            })),
          ),
        );
      case "GET /me/albums":
        return ok(
          this.page(
            url,
            this.savedAlbums.map(({ added_at, id }) => ({
              added_at,
              album: this.albumWithTracks(id),
            })),
          ),
        );
      case "GET /me/following": {
        const limit = Number(query.limit ?? 20);
        const start = query.after ? this.followed.indexOf(query.after) + 1 : 0;
        const ids = this.followed.slice(start, start + limit);
        let next: string | null = null;
        if (start + limit < this.followed.length) {
          const nextUrl = new URL(url);
          nextUrl.searchParams.set("after", ids.at(-1)!);
          next = nextUrl.toString();
        }
        return ok({
          artists: {
            items: ids.map((id) => this.artists.get(id)),
            next,
            total: this.followed.length,
            limit,
          },
        });
      }
      case "GET /me/playlists":
        return ok(
          this.page(
            url,
            [...this.playlists.values()].map((entry) =>
              this.playlistMeta(entry),
            ),
          ),
        );
      case "POST /me/playlists": {
        const playlist = this.playlist(body.name, [], {
          id: pad(`new${this.nextId}`),
          description: body.description ?? "",
          public: body.public ?? true,
        });
        this.nextId += 1;
        return { status: 201, body: this.playlistMeta(playlist) };
      }
      case "GET /me/library/contains":
        return ok(uris().map((uri) => this.isInLibrary(uri)));
      case "PUT /me/library":
      case "DELETE /me/library":
        if (uris().length === 0 || uris().length > 40) {
          return error(400, "Between 1 and 40 URIs are allowed");
        }
        this.changeLibrary(uris(), method === "PUT");
        // The real endpoint also answers without a body.
        return ok();
      case "GET /me/player/recently-played":
        return ok({
          items: this.recentlyPlayed
            .filter(
              (play) =>
                new Date(play.played_at).getTime() > Number(query.after ?? 0),
            )
            .map(({ played_at, id }) => ({
              played_at,
              track: this.tracks.get(id),
            })),
          next: null,
        });
      case "PUT /me/player/play":
        return { status: 204 };
      case "GET /tracks":
      case "GET /albums":
      case "GET /artists": {
        const resource = path.slice(1) as "tracks" | "albums" | "artists";
        const ids = (query.ids ?? "").split(",");
        return ok({
          [resource]: ids.map((id) => this[resource].get(id) ?? null),
        });
      }
      case "GET /search": {
        const words = (query.q ?? "")
          .replace(/\b(track|artist|album):/g, " ")
          .toLowerCase()
          .split(/\s+/)
          .filter(Boolean);
        const isrc = /\bisrc:(\w+)/.exec(query.q ?? "")?.[1];
        const matches = (entry: any) => {
          if (isrc) {
            return entry.external_ids?.isrc === isrc;
          }
          const text = [
            entry.name,
            entry.album?.name ?? "",
            ...(entry.artists ?? []).map((a: any) => a.name),
          ]
            .join(" ")
            .toLowerCase();
          return words.every((word) => text.includes(word));
        };
        const result: Record<string, unknown> = {};
        for (const type of (query.type ?? "track").split(",")) {
          const map = {
            track: this.tracks,
            album: this.albums,
            artist: this.artists,
          }[type];
          result[`${type}s`] = this.page(
            url,
            [...(map?.values() ?? [])].filter(matches),
            10,
          );
        }
        return ok(result);
      }
      default:
    }

    const [, resource, id, child] = path.split("/") as string[];
    if (method === "GET" && resource && id && !child) {
      const map = {
        tracks: this.tracks,
        albums: this.albums,
        artists: this.artists,
      }[resource];
      const entry = map?.get(id);
      if (entry) {
        return ok(entry);
      }
    }
    if (method === "GET" && resource === "albums" && id && child === "tracks") {
      return ok(
        this.page(
          url,
          [...this.tracks.values()].filter((track) => track.album?.id === id),
        ),
      );
    }
    if (
      method === "GET" &&
      resource === "artists" &&
      id &&
      child === "albums"
    ) {
      return ok(
        this.page(
          url,
          [...this.albums.values()].filter((album) =>
            album.artists.some((artist: any) => artist.id === id),
          ),
        ),
      );
    }
    if (resource === "playlists" && id) {
      return this.handlePlaylist(method, url, id, child, body);
    }
    return error(404, `No fake for ${route}`);
  }

  private handlePlaylist(
    method: string,
    url: URL,
    id: string,
    child: string | undefined,
    body: any,
  ) {
    const playlist = this.playlists.get(id);
    if (!playlist) {
      return {
        status: 404,
        body: { error: { status: 404, message: "Playlist not found" } },
      };
    }
    const owned = playlist.meta.owner.id === this.me.id;
    if (method !== "GET" && !owned && !playlist.meta.collaborative) {
      return {
        status: 403,
        body: { error: { status: 403, message: "Not your playlist" } },
      };
    }
    if (!child) {
      if (method === "PUT") {
        Object.assign(playlist.meta, body);
        return { status: 200 };
      }
      return { status: 200, body: this.playlistMeta(playlist) };
    }
    if (method === "GET") {
      return {
        status: 200,
        body: this.page(
          url,
          playlist.items.map(({ added_at, id: trackId }) => ({
            added_at,
            is_local: false,
            item: this.tracks.get(trackId),
          })),
        ),
      };
    }
    const added_at = new Date().toISOString();
    const toItems = (list: string[]) =>
      list.map((uri) => ({ added_at, id: uri.split(":")[2]! }));
    if (method === "POST") {
      if (body.uris.length > 100) {
        return { status: 400, body: { error: { status: 400 } } };
      }
      const position = body.position ?? playlist.items.length;
      playlist.items.splice(position, 0, ...toItems(body.uris));
    } else if (method === "DELETE") {
      const removed = new Set(
        body.items.map((item: { uri: string }) => item.uri.split(":")[2]),
      );
      playlist.items = playlist.items.filter((item) => !removed.has(item.id));
    } else if (body.uris) {
      playlist.items = toItems(body.uris);
    }
    playlist.meta.snapshot_id = this.snapshotId();
    return {
      status: method === "POST" ? 201 : 200,
      body: { snapshot_id: playlist.meta.snapshot_id },
    };
  }
}

function argument(name: string) {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? undefined : process.argv[index + 1];
}

if (process.argv[1]?.endsWith("fakeSpotify.ts")) {
  const fake = new FakeSpotify();
  const library = argument("library");
  if (library) {
    fake.loadLibrary(JSON.parse(readFileSync(library, "utf8")));
  }
  const port = await fake.listen(Number(argument("port") ?? 8099));
  console.log(
    `Fake Spotify on http://127.0.0.1:${port}/v1 with ${fake.savedTracks.length} liked songs, ${fake.savedAlbums.length} albums, ${fake.followed.length} artists, ${fake.playlists.size} playlists`,
  );
}
