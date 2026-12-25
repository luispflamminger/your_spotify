import { Server } from "http";
import { AddressInfo } from "net";

import { sign } from "jsonwebtoken";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";

import { updateDuplicates } from ".";
import { createTestUser } from "../../../test/helpers";
import { app } from "../../app";
import { addPlays } from "../../database";
import {
  AlbumModel,
  ArtistModel,
  InfosModel,
  PrivateDataModel,
  TrackModel,
} from "../../database/Models";
import { getSameIds } from "../../database/queries/duplicates";
import { ItemType } from "../../database/queries/stats";
import { mergeAlbums } from "../../spotify/catalogMerge";
import { UNKNOWN_ALBUM, UNKNOWN_SONG } from "../../spotify/unknownNames";
import { getDay } from "../insights";
import { getContext } from "../playlists/context";

let server: Server;
let user: Awaited<ReturnType<typeof createTestUser>>["user"];
let cookie: string;

beforeAll(async () => {
  server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
});

afterAll(() => new Promise((resolve) => server.close(resolve)));

const track = (
  id: string,
  name: string,
  album: string,
  seconds = 200,
  artist = "artist",
) => ({ id, name, album, artists: [artist], duration_ms: seconds * 1000 });

const album = (id: string, name: string, values: object = {}) => ({
  id,
  name,
  artists: ["artist"],
  album_type: "album",
  ...values,
});

let minute = 0;

/** Plays of one track, each at another time. */
const plays = (id: string, albumId: string, count: number) =>
  Array.from({ length: count }, () => ({
    id,
    albumId,
    primaryArtistId: "artist",
    artistIds: ["artist"],
    durationMs: 200_000,
    played_at: new Date(Date.UTC(2024, 0, 1, 0, (minute += 5))),
  }));

const play = (id: string, albumId: string, count: number) =>
  InfosModel.create(
    plays(id, albumId, count).map((info) => ({ ...info, owner: user._id })),
  );

async function get(path: string) {
  const { port } = server.address() as AddressInfo;
  const response = await fetch(`http://127.0.0.1:${port}${path}`, {
    headers: { cookie },
  });
  return (await response.json()) as any;
}

const RANGE = "start=2023-01-01&end=2025-01-01&timeSplit=all&nb=10";

const topSongs = async () =>
  (await get(`/spotify/top/songs?${RANGE}`)).map((entry: any) => [
    entry.track.id,
    entry.count,
  ]);

const topAlbums = async () =>
  (await get(`/spotify/top/albums?${RANGE}`)).map((entry: any) => [
    entry.album.id,
    entry.count,
    entry.differents,
  ]);

const stored = () =>
  InfosModel.find({}, { _id: 0, id: 1, songId: 1, releaseId: 1 })
    .sort({ played_at: 1 })
    .lean();

beforeEach(async () => {
  ({ user } = await createTestUser());
  await PrivateDataModel.create({ jwtPrivateKey: "secret" });
  cookie = `token=${sign({ userId: user._id.toString() }, "secret")}`;
  await ArtistModel.create({ id: "artist", name: "Artist" });
});

/** One song on a single and on an album, and another song that beats both. */
async function seedTwoIds() {
  await AlbumModel.create([
    album("lp", "Record", { release_date: "2020-01-01" }),
    album("lp-again", "Record", { release_date: "2020-01-01" }),
    album("other", "Other"),
  ]);
  await TrackModel.create([
    track("first", "Don’t  Stop", "lp"),
    track("second", "don't stop", "lp-again", 202),
    track("rival", "Rival", "other"),
  ]);
  await play("first", "lp", 4);
  await play("second", "lp-again", 3);
  await play("rival", "other", 5);
}

test("the top lists count the IDs of a song and an album together", async () => {
  await seedTwoIds();
  expect(await topSongs()).toEqual([
    ["rival", 5],
    ["first", 4],
    ["second", 3],
  ]);

  await updateDuplicates();

  expect(await topSongs()).toEqual([
    ["first", 7],
    ["rival", 5],
  ]);
  expect(await topAlbums()).toEqual([
    ["lp", 7, 1],
    ["other", 5, 1],
  ]);
});

test("the pages show all plays, whichever ID the address has", async () => {
  await seedTwoIds();
  await updateDuplicates();

  for (const id of ["first", "second"]) {
    const song = await get(`/track/${id}/stats`);
    expect(song.total).toMatchObject({ count: 7, songs: 1 });
    expect(song.track.id).toBe(id);
    const rank = await get(`/track/${id}/rank`);
    expect(rank.rank).toBe(1);
    // The page finds itself among its neighbours.
    expect(rank.neighbours.map((n: any) => [n.id, n.count])).toEqual([
      [id, 7],
      ["rival", 5],
    ]);
    const ranks = await get(`/spotify/top/ranks?${RANGE}&type=track&ids=${id}`);
    expect(ranks.ranks).toEqual({ [id]: 1 });
  }
  for (const id of ["lp", "lp-again"]) {
    const page = await get(`/album/${id}/stats`);
    expect(page.total.count).toBe(7);
    expect(page.tracks.map((t: any) => [t.track.id, t.count])).toEqual([
      ["first", 7],
    ]);
  }
  const artist = await get("/artist/artist/stats");
  expect(artist.total.songs).toBe(2);
  expect(artist.mostListened[0]).toMatchObject({ count: 7 });
});

test("other versions, lengths and albums with one name stay apart", async () => {
  await AlbumModel.create([
    album("blue", "Artist", { release_date: "1994-05-10" }),
    album("green", "Artist", { release_date: "2001-05-15" }),
    album("single", "Artist", { album_type: "single" }),
  ]);
  await TrackModel.create([
    track("studio", "Song", "blue"),
    track("remix", "Song (Remix)", "blue"),
    track("live", "Song - Live", "blue"),
    track("long", "Song", "blue", 220),
    track("cover", "Song", "blue", 200, "somebody else"),
    track("hit", "Hit", "green", 180),
    track("solo", "Solo", "single", 100),
  ]);
  for (const id of ["studio", "remix", "live", "long", "cover"]) {
    await play(id, "blue", 2);
  }
  await play("hit", "green", 2);
  await play("solo", "single", 2);

  await updateDuplicates();

  const marked = await InfosModel.countDocuments({
    $or: [{ songId: { $exists: true } }, { releaseId: { $exists: true } }],
  });
  expect(marked).toBe(0);
});

test("a release from another year with the same songs is the same album", async () => {
  await AlbumModel.create([
    album("original", "Record", { release_date: "1990-01-01" }),
    album("reissue", "Record", { release_date: "2015-01-01" }),
  ]);
  await TrackModel.create([
    track("old", "Song", "original"),
    track("new", "Song", "reissue"),
  ]);
  await play("old", "original", 2);
  await play("new", "reissue", 1);

  await updateDuplicates();

  expect((await getSameIds(ItemType.album, "reissue")).main).toBe("original");
});

test("short steps in the length do not add up", async () => {
  await AlbumModel.create(album("lp", "Record"));
  await TrackModel.create([
    track("short", "Song", "lp", 200),
    track("middle", "Song", "lp", 203),
    track("long", "Song", "lp", 206),
  ]);
  await play("short", "lp", 3);
  await play("middle", "lp", 2);
  await play("long", "lp", 1);

  await updateDuplicates();

  expect((await getSameIds(ItemType.track, "short")).ids.sort()).toEqual([
    "middle",
    "short",
  ]);
});

test("the main ID changes only when another has far more plays", async () => {
  await seedTwoIds();
  await updateDuplicates();
  const main = async () => (await getSameIds(ItemType.track, "second")).main;

  // 5 to 4: more plays, but not enough.
  await play("second", "lp-again", 2);
  await updateDuplicates();
  expect(await main()).toBe("first");

  // 6 to 4 is half as much again.
  await play("second", "lp-again", 1);
  await updateDuplicates();
  expect(await main()).toBe("second");
  expect(
    await InfosModel.countDocuments({
      id: "second",
      songId: { $exists: true },
    }),
  ).toBe(0);
});

test("a second run writes nothing, and an ended group is removed", async () => {
  await seedTwoIds();
  expect(await updateDuplicates()).toContain("6 changes");
  const before = await stored();
  expect(await updateDuplicates()).toContain(" 0 changes");
  expect(await stored()).toEqual(before);

  await TrackModel.updateOne({ id: "second" }, { name: "Another song" });
  await AlbumModel.updateOne({ id: "lp-again" }, { name: "Another record" });
  await updateDuplicates();
  expect((await stored()).filter((p) => p.songId || p.releaseId)).toEqual([]);
});

test("new plays count with their group at once", async () => {
  await seedTwoIds();
  await updateDuplicates();

  await addPlays(user._id.toString(), [
    ...plays("second", "lp-again", 1),
    ...plays("rival", "other", 1),
  ]);

  expect((await stored()).slice(-2)).toEqual([
    { id: "second", songId: "first", releaseId: "lp" },
    { id: "rival" },
  ]);
});

test("the plays follow when a provisional album gets its real ID", async () => {
  await AlbumModel.create([album("local-lp", "Record"), album("cd", "Record")]);
  await TrackModel.create([
    track("first", "Song", "local-lp"),
    track("second", "Other song", "cd"),
  ]);
  await play("first", "local-lp", 3);
  await play("second", "cd", 1);
  await updateDuplicates();
  await AlbumModel.create(album("lp", "Record"));

  await mergeAlbums(new Map([["local-lp", "lp"]]));

  expect(await topAlbums()).toEqual([["lp", 4, 2]]);
});

test("playlists and Insights count the plays of all releases", async () => {
  await seedTwoIds();
  await updateDuplicates();

  const { songs } = await getContext(user._id.toString());
  // Also for a release that the user did not play most, for example a liked one.
  expect(songs.get("second")?.plays).toBe(7);
  expect(songs.get("first")?.plays).toBe(7);

  const day = await getDay(user, "2024-01-01");
  expect(new Set(day.plays.map(({ songId }) => songId))).toEqual(
    new Set(["first", "rival"]),
  );
});

test("songs and albums without a known name stay apart", async () => {
  await AlbumModel.create([
    album("lp", UNKNOWN_ALBUM),
    album("cd", UNKNOWN_ALBUM),
  ]);
  await TrackModel.create([
    track("first", UNKNOWN_SONG, "lp"),
    track("second", UNKNOWN_SONG, "cd"),
  ]);
  await play("first", "lp", 2);
  await play("second", "cd", 1);
  expect(await updateDuplicates()).toContain(" 0 changes");
});
