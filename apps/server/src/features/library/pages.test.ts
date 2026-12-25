import { beforeEach, expect, test } from "vitest";

import { createLibraryUser, daysAgo, play } from "../../../test/library";
import { spotify } from "../../../test/setup";
import { getActivities, undoActivity } from "../activity";
import {
  dismissAlbums,
  getAlbumsPage,
  restoreAlbums,
  saveAlbums,
} from "./albums";
import { getLibraryOverview, getPlaylistsHealth } from "./statistics";
import { syncLibrary } from "./sync";

let userId: string;
let artist: any;

beforeEach(async () => {
  ({ userId } = await createLibraryUser());
  artist = spotify.artist("Artist");
});

const sync = () => syncLibrary(userId, { complete: true });

function addAlbum(name: string, songs: number, overrides = {}) {
  const album = spotify.album(name, [artist], {
    total_tracks: songs,
    ...overrides,
  });
  const tracks: any[] = Array.from({ length: songs }, (_, i) =>
    spotify.track(`${name} song ${i}`, album),
  );
  return { album, tracks };
}

const forYou = async () => (await getAlbumsPage(userId)).forYou;

test("ranks albums with liked songs and explains them", async () => {
  const { tracks: good } = addAlbum("Good", 12);
  const { tracks: known } = addAlbum("Known", 5);
  const { tracks: saved, album } = addAlbum("Saved", 8);
  good.slice(0, 4).forEach((track) => spotify.like(track));
  known.forEach((track) => spotify.like(track));
  saved.slice(0, 4).forEach((track) => spotify.like(track));
  spotify.saveAlbum(album);
  await sync();

  expect(await forYou()).toMatchObject([
    {
      name: "Good",
      liked: 4,
      heard: 4,
      totalTracks: 12,
      reason: "You like 4 of its 12 songs, and never played the other 8",
    },
  ]);
  await play(userId, good[0].id, [daysAgo(2)]);
  expect((await forYou())[0]).toMatchObject({ plays: 1, heard: 4 });
});

test("counts likes on all editions of an album", async () => {
  const { tracks } = addAlbum("Album", 10);
  const deluxe = spotify.album("Album (Deluxe Edition)", [artist], {
    total_tracks: 15,
  });
  spotify.like(tracks[0]);
  spotify.like(tracks[1]);
  // The same song on both editions is one liked song.
  spotify.like(spotify.track("Album song 1", deluxe, { id: "deluxe1" }));
  spotify.like(spotify.track("Bonus", deluxe, { id: "deluxe2" }));
  spotify.like(spotify.track("Bonus 2", deluxe, { id: "deluxe3" }));
  await sync();
  expect(await forYou()).toMatchObject([
    { name: "Album (Deluxe Edition)", liked: 4, totalTracks: 15 },
  ]);
});

test("a saved or dismissed album leaves the page", async () => {
  for (const name of ["One", "Two"]) {
    const { tracks } = addAlbum(name, 10);
    tracks.slice(0, 3).forEach((track) => spotify.like(track));
  }
  await sync();
  const [first, second] = await forYou();
  const { activityId } = await saveAlbums(userId, [first!.id]);
  await dismissAlbums(userId, [second!.id]);
  expect(spotify.savedAlbums).toMatchObject([{ id: first!.id }]);
  expect(await forYou()).toEqual([]);

  const { items } = await getActivities(userId, { limit: 1 });
  expect(items[0]!.title).toBe("Saved 1 album");
  expect(activityId).toBe(items[0]!._id.toString());
  await undoActivity(userId, activityId!);
  expect(spotify.savedAlbums).toEqual([]);
  expect(await forYou()).toEqual([]);

  await restoreAlbums(userId, [first!.id, second!.id]);
  expect(await forYou()).toHaveLength(2);
});

test("shows saved albums that are partly heard", async () => {
  const { album, tracks } = addAlbum("Half", 4);
  const { album: unheard } = addAlbum("Unheard", 4);
  spotify.saveAlbum(album);
  spotify.saveAlbum(unheard);
  await sync();
  await play(userId, tracks[0].id, [daysAgo(3)]);
  await play(userId, tracks[1].id, [daysAgo(3)]);
  expect((await getAlbumsPage(userId)).unfinished).toMatchObject([
    { name: "Half", reason: "2 songs of 4 left to hear" },
    { name: "Unheard", reason: "You saved it, but never played it" },
  ]);
});

test("gives the statistics of the library", async () => {
  const { tracks } = addAlbum("Album", 4);
  spotify.like(tracks[0], daysAgo(70).toISOString());
  spotify.like(tracks[1], daysAgo(5).toISOString());
  spotify.playlist("Mine", [tracks[1], tracks[2]]);
  await sync();
  await play(userId, tracks[0].id, [daysAgo(70)]);
  await play(userId, tracks[1].id, [daysAgo(1)]);
  await play(userId, tracks[2].id, [daysAgo(1), daysAgo(2)]);

  const overview = await getLibraryOverview(userId);
  expect(overview).toMatchObject({
    counts: { tracks: 2, playlists: 1, ownPlaylists: 1 },
    listeningInLibrary: { allTime: 0.5, lastYear: 0.5 },
    withoutPlaylist: 1,
    neverPlayedSince: { count: 1, tracks: [{ name: "Album song 0" }] },
    oldestLikes: [{ name: "Album song 0" }, { name: "Album song 1" }],
    mostLikedArtists: [{ name: "Artist", count: 2 }],
  });
  // Months without likes are in the list too.
  const counts = overview.likesByMonth.map(({ count }) => count);
  expect(counts.length).toBeGreaterThanOrEqual(3);
  expect(counts.reduce((a, b) => a + b, 0)).toBe(2);
});

test("an empty library has statistics too", async () => {
  await sync();
  expect(await getLibraryOverview(userId)).toMatchObject({
    likesByMonth: [],
    listeningInLibrary: { allTime: null },
  });
  expect(await getAlbumsPage(userId)).toEqual({ forYou: [], unfinished: [] });
  expect((await getPlaylistsHealth(userId)).playlists).toEqual([]);
});

test("describes the state of the playlists", async () => {
  const { tracks } = addAlbum("Album", 4);
  spotify.like(tracks[0]);
  spotify.playlist("Big", [...tracks, tracks[0]]);
  spotify.playlist("Part", tracks.slice(0, 2));
  spotify.playlist("Other", tracks, { owner: { id: "somebody" } });
  await sync();
  await play(userId, tracks[3].id, [daysAgo(4)]);

  const { playlists, unknown } = await getPlaylistsHealth(userId);
  expect(unknown).toBe(1);
  expect(playlists).toMatchObject([
    {
      name: "Big",
      total: 5,
      duplicates: 1,
      liked: 2,
      playsOfYear: 1,
      mostSimilar: { name: "Part", shared: 2, share: 0.5 },
    },
    { name: "Part", mostSimilar: { name: "Big", share: 1 } },
  ]);
  expect(playlists[1]!.lastPlayedAt).toBeUndefined();
});
