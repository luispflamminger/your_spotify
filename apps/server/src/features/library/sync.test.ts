import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { createTestUser } from "../../../test/helpers";
import { createLibraryUser, daysAgo } from "../../../test/library";
import { spotify } from "../../../test/setup";
import { AlbumModel, LibraryStateModel } from "../../database/Models";
import { SpotifyAPI } from "../../tools/apis/spotifyApi";
import { deleteUser } from "../../tools/user";
import { onNewLikedTracks } from "./events";
import {
  getFollowedArtists,
  getLikedTracks,
  getLikedTracksWithoutPlaylist,
  getPlaylistsWithItems,
  getSavedAlbums,
} from "./queries";
import { getLibraryStatus, LibraryStatus } from "./status";
import { syncLibrary } from "./sync";

let userId: string;
let album: any;

beforeEach(async () => {
  ({ userId } = await createLibraryUser());
  album = spotify.album("Album", [spotify.artist("Artist")], {
    total_tracks: 12,
  });
});

const unsubscribe: (() => void)[] = [];
afterEach(() => unsubscribe.splice(0).forEach((stop) => stop()));

const likeSongs = (from: number, to: number) => {
  for (let i = from; i < to; i += 1) {
    spotify.like(
      spotify.track(`Song ${i}`, album),
      new Date(Date.UTC(2024, 0, 1) + i * 60_000).toISOString(),
    );
  }
};

const reads = (path: string) =>
  spotify.calls.filter((call) => call.method === "GET" && call.path === path)
    .length;

const likedNames = async () =>
  (await getLikedTracks(userId)).map((track) => track.name);

/** Makes the next sync read the complete lists again. */
const expireFullSync = () =>
  LibraryStateModel.updateMany(
    {},
    {
      $set: Object.fromEntries(
        ["tracks", "albums", "artists", "playlists"].flatMap((list) => [
          [`lists.${list}.fullSyncedAt`, daysAgo(2)],
          [`lists.${list}.syncedAt`, daysAgo(2)],
        ]),
      ),
    },
  );

test("copies the complete library", async () => {
  likeSongs(0, 60);
  spotify.saveAlbum(album);
  spotify.follow(spotify.artist("Followed", { images: [{ url: "a.jpg" }] }));
  const song = spotify.tracks.get(spotify.savedTracks[0]!.id);
  spotify.playlist("Mine", [song]);
  spotify.playlist("Other", [song], { owner: { id: "somebody" } });

  await syncLibrary(userId);

  const liked = await getLikedTracks(userId);
  expect(liked).toHaveLength(60);
  expect(liked[0]).toMatchObject({
    name: "Song 59",
    addedAt: new Date(Date.UTC(2024, 0, 1, 0, 59)),
    isrc: song.external_ids.isrc,
    artists: [{ name: "Artist" }],
    album: { name: "Album", totalTracks: 12 },
  });
  expect(await getSavedAlbums(userId)).toMatchObject([
    { name: "Album", totalTracks: 12, artists: [{ name: "Artist" }] },
  ]);
  const [followed] = await getFollowedArtists(userId);
  expect(followed).toMatchObject({ name: "Followed", image: "a.jpg" });
  // Nobody knows since when the artists of the first sync are followed.
  expect(followed!.addedAt).toBeUndefined();
  const [mine, other] = await getPlaylistsWithItems(userId);
  expect(mine).toMatchObject({ own: true, items: [{ id: song.id }] });
  expect(other).toMatchObject({ own: false, editable: false });
  expect(other!.items).toBeUndefined();
  expect(await getLikedTracksWithoutPlaylist(userId)).toHaveLength(59);
  expect(await getLibraryStatus(userId)).toMatchObject({
    needsReconnect: false,
    ready: true,
    failed: [],
  });
});

test("says how far the first sync is", async () => {
  likeSongs(0, 120);
  spotify.playlist("Mine", []);
  const seen: LibraryStatus[] = [];
  const { savedTracksPages, playlistItems } = SpotifyAPI.prototype;
  vi.spyOn(SpotifyAPI.prototype, "savedTracksPages").mockImplementation(
    async function* pages(this: SpotifyAPI, config) {
      for await (const page of savedTracksPages.call(this, config)) {
        yield page;
        seen.push(await getLibraryStatus(userId));
      }
    },
  );
  vi.spyOn(SpotifyAPI.prototype, "playlistItems").mockImplementation(
    async function items(this: SpotifyAPI, ...args) {
      seen.push(await getLibraryStatus(userId));
      return playlistItems.apply(this, args);
    },
  );
  await syncLibrary(userId);
  vi.restoreAllMocks();

  const all = { list: "tracks", total: 120 };
  expect(seen).toMatchObject([
    { complete: [], reading: { ...all, done: 50 } },
    { complete: [], reading: { ...all, done: 100 } },
    { complete: [], reading: { ...all, done: 120, secondsLeft: 0 } },
    {
      complete: ["tracks", "albums", "artists"],
      reading: { list: "playlists", done: 0, total: 1 },
    },
  ]);
  expect(await getLibraryStatus(userId)).toMatchObject({
    ready: true,
    syncing: false,
    complete: ["tracks", "albums", "artists", "playlists"],
    reading: undefined,
  });
});

test("reads only the newest page when it has a known song", async () => {
  likeSongs(0, 120);
  await syncLibrary(userId);
  spotify.calls = [];
  likeSongs(120, 122);

  await syncLibrary(userId);

  expect((await likedNames())[0]).toBe("Song 121");
  expect(reads("/me/tracks")).toBe(1);
  // These lists are not sorted by date, so they are read once an hour.
  expect(reads("/me/following")).toBe(0);
  expect(reads("/me/playlists")).toBe(0);
});

test("adds the track count to albums that were stored without it", async () => {
  await AlbumModel.create({ id: album.id, name: "Album" });
  likeSongs(0, 1);
  await syncLibrary(userId);
  expect(await AlbumModel.findOne({ id: album.id }).lean()).toMatchObject({
    total_tracks: 12,
  });
});

test("reads the tracks of a playlist again only after a change", async () => {
  likeSongs(0, 2);
  const songs = [...spotify.tracks.values()];
  const { meta } = spotify.playlist("Mine", [songs[0]]);
  await syncLibrary(userId);
  await syncLibrary(userId, { complete: true });
  expect(reads(`/playlists/${meta.id}/items`)).toBe(1);

  spotify.playlist("Mine", songs);
  await syncLibrary(userId, { complete: true });
  expect(reads(`/playlists/${meta.id}/items`)).toBe(2);
  expect((await getPlaylistsWithItems(userId))[0]!.items).toHaveLength(2);
});

test("finds removed items with a full sync", async () => {
  likeSongs(0, 3);
  spotify.saveAlbum(album);
  spotify.follow(spotify.artist("Followed"));
  spotify.playlist("Mine", []);
  await syncLibrary(userId);

  spotify.savedTracks.splice(1, 1);
  spotify.savedAlbums = [];
  spotify.followed = [];
  spotify.playlists.clear();
  await expireFullSync();
  await syncLibrary(userId);

  expect(await likedNames()).toEqual(["Song 2", "Song 0"]);
  expect(await getSavedAlbums(userId)).toEqual([]);
  expect(await getFollowedArtists(userId)).toEqual([]);
  expect(await getPlaylistsWithItems(userId)).toEqual([]);
});

test("a song that is liked again gets the new date", async () => {
  likeSongs(0, 1);
  await syncLibrary(userId);
  const { id } = spotify.savedTracks[0]!;
  spotify.savedTracks = [];
  await syncLibrary(userId, { complete: true });
  expect(await likedNames()).toEqual([]);

  const likedAt = new Date("2025-05-05T00:00:00Z");
  spotify.like({ id }, likedAt.toISOString());
  await syncLibrary(userId);
  expect((await getLikedTracks(userId))[0]!.addedAt).toEqual(likedAt);
});

const RATE_LIMIT = {
  body: { error: { status: 429, reason: "QUOTA_EXCEEDED" } },
  headers: { "Retry-After": "1" },
};

test("a quota error in the middle of a full sync removes nothing", async () => {
  likeSongs(0, 120);
  await syncLibrary(userId);
  await expireFullSync();
  spotify.savedTracks.splice(0, 1);
  // The first page works, the second one does not.
  spotify.failNext("GET", /^\/me\/tracks$/, 429, { ...RATE_LIMIT, after: 1 });

  expect((await syncLibrary(userId)).failed).toEqual(["tracks"]);

  expect(await likedNames()).toHaveLength(120);
  expect(await getLibraryStatus(userId)).toMatchObject({
    ready: true,
    failed: ["tracks"],
  });
  // The next sync reads the complete list again and finds the removal.
  await new Promise((resolve) => setTimeout(resolve, 1100));
  expect((await syncLibrary(userId)).removed.tracks).toBe(1);
  expect((await getLibraryStatus(userId)).failed).toEqual([]);
});

test("an aborted read of the newest songs is not taken as complete", async () => {
  likeSongs(0, 10);
  await syncLibrary(userId);
  likeSongs(10, 80);
  spotify.failNext("GET", /^\/me\/tracks$/, 500, { after: 1 });
  await syncLibrary(userId);
  expect(await likedNames()).toHaveLength(10);

  spotify.calls = [];
  await syncLibrary(userId);
  expect(await likedNames()).toHaveLength(80);
});

test("does not trust an empty answer", async () => {
  likeSongs(0, 3);
  await syncLibrary(userId);
  spotify.failNext("GET", /^\/me\/tracks$/, 200, {
    body: { items: [], next: null, total: 0 },
  });
  await syncLibrary(userId, { complete: true });
  expect(await likedNames()).toHaveLength(3);
});

test("missing permissions ask for a new sign-in until they work", async () => {
  likeSongs(0, 1);
  for (const path of [/^\/me\/tracks$/, /^\/me\/following$/]) {
    spotify.failNext("GET", path, 403, {
      body: { error: { status: 403, message: "Insufficient client scope" } },
    });
  }
  await syncLibrary(userId);
  expect(await getLibraryStatus(userId)).toMatchObject({
    needsReconnect: true,
    missingScopes: [],
    ready: false,
  });
  await syncLibrary(userId);
  expect(await getLibraryStatus(userId)).toMatchObject({
    needsReconnect: false,
    ready: true,
  });
});

test("an old sign-in lacks the permissions", async () => {
  const { userId: oldUser } = await createTestUser("old");
  const status = await getLibraryStatus(oldUser);
  expect(status.needsReconnect).toBe(true);
  expect(status.missingScopes).toContain("user-follow-modify");
});

test("announces new songs, again after a failure, but not the first ones", async () => {
  likeSongs(0, 3);
  const announced: string[][] = [];
  const handler = vi.fn(async (_: string, tracks: { name: string }[]) => {
    announced.push(tracks.map((track) => track.name));
  });
  unsubscribe.push(onNewLikedTracks(handler));
  await syncLibrary(userId);
  expect(handler).not.toHaveBeenCalled();

  likeSongs(3, 5);
  handler.mockRejectedValueOnce(new Error("broken"));
  await syncLibrary(userId);
  expect(announced).toEqual([]);
  await syncLibrary(userId);
  await syncLibrary(userId);
  expect(announced).toEqual([["Song 4", "Song 3"]]);
});

test("skips local files and unavailable songs", async () => {
  likeSongs(0, 1);
  spotify.like(spotify.track("Local", album, { id: "", is_local: true }));
  spotify.savedTracks.unshift({
    added_at: new Date().toISOString(),
    id: "gone",
  });
  await syncLibrary(userId);
  expect(await likedNames()).toEqual(["Song 0"]);
});

test("reads the other playlists when one is not available", async () => {
  likeSongs(0, 1);
  const songs = [...spotify.tracks.values()];
  const { meta } = spotify.playlist("Broken", songs);
  spotify.playlist("Mine", songs);
  spotify.failNext("GET", new RegExp(`/playlists/${meta.id}/items`), 404);
  await syncLibrary(userId);
  const [broken, mine] = await getPlaylistsWithItems(userId);
  expect(broken!.items).toBeUndefined();
  expect(mine!.items).toHaveLength(1);
});

test("deleting a user keeps the songs in the library of another one", async () => {
  likeSongs(0, 1);
  await syncLibrary(userId);
  const { userId: otherUser } = await createTestUser("other");
  await deleteUser(otherUser);
  expect(await likedNames()).toEqual(["Song 0"]);
  await deleteUser(userId);
  expect(await likedNames()).toEqual([]);
  expect(await AlbumModel.countDocuments()).toBe(0);
});
