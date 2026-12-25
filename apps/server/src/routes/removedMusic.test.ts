import { Server } from "http";
import { AddressInfo } from "net";

import { sign } from "jsonwebtoken";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";

import { createLibraryUser, daysAgo } from "../../test/library";
import { spotify } from "../../test/setup";
import { app } from "../app";
import {
  AlbumModel,
  ArtistModel,
  InfosModel,
  LibraryItemModel,
  LibraryPlaylistModel,
  PrivateDataModel,
  TrackModel,
} from "../database/Models";
import { getLikedTracks } from "../features/library/queries";
import { getSongs } from "../features/library/songs";
import { syncLibrary } from "../features/library/sync";
import { updateArtists } from "../features/radar/artists";
import { storeIterationOfLoop } from "../spotify/dbTools";
import { repairIncompleteCatalog } from "../spotify/repairReferences";
import { Database } from "../tools/database";

// Spotify gives no name for music that it removed, and sometimes no album and
// no artists. Every page must work with it.

const PLAYS_PER_TRACK = 40;

let server: Server;
let userId: string;
let cookie: string;
let removed: any[];
let known: any;

beforeAll(async () => {
  server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
});

afterAll(() => new Promise((resolve) => server.close(resolve)));

beforeEach(async () => {
  ({ userId } = await createLibraryUser());
  await PrivateDataModel.create({ jwtPrivateKey: "secret" });
  cookie = `token=${sign({ userId }, "secret")}`;
  removed = spotify.removedTracks();
  known = spotify.track(
    "Known",
    spotify.album("Album", [spotify.artist("Artist")]),
  );
});

const PAGES = [
  "/spotify/gethistory?number=20&offset=0",
  "/spotify/history?timezone=UTC",
  ...[
    "most_listened",
    "most_listened_artist",
    "songs_per",
    "time_per",
    "album_date_ratio",
    "feat_ratio",
    "different_artists_per",
  ].map((name) => `/spotify/${name}?start=2020-01-01&timeSplit=year`),
  ...["songs", "artists", "albums"].map(
    (name) =>
      `/spotify/top/${name}?start=2020-01-01&end=2100-01-01&nb=20&offset=0`,
  ),
  "/spotify/top/sessions?start=2020-01-01",
  "/search/unknown",
  "/recap/periods",
  "/recap/all",
  ...["life", "rhythm", "discovery", "records", "places"].map(
    (name) => `/insights/${name}`,
  ),
  "/insights/on-this-day",
  "/genres/profile",
  "/genres/map",
  "/library/overview",
  "/library/playlists",
  "/library/albums",
  "/library/care",
  "/library/care/like-played-songs",
  "/library/care/follow-liked-artists",
  "/library/care/remove-duplicates",
  "/smart-playlists",
  "/smart-playlists/inbox",
  "/smart-playlists/proposals",
  "/smart-playlists/sorting",
  "/smart-playlists/seeds?query=un",
  "/smart-playlists/genres",
  "/radar/artists",
  "/radar/releases",
  "/radar/teaser",
];

async function get(path: string) {
  const { port } = server.address() as AddressInfo;
  const response = await fetch(`http://127.0.0.1:${port}${path}`, {
    headers: { cookie },
  });
  return { status: response.status, text: await response.text() };
}

/** Returns the answers of all pages, after a check that none has failed. */
async function openAllPages() {
  const answers = new Map<string, string>();
  const broken: string[] = [];
  for (const page of PAGES) {
    const { status, text } = await get(page);
    answers.set(page, text);
    if (status !== 200) {
      broken.push(`${status} ${page}`);
    }
  }
  expect(broken).toEqual([]);
  return answers;
}

const playsOf = (tracks: any[]) =>
  Array.from({ length: PLAYS_PER_TRACK }, (_, day) =>
    tracks.map((track, index) => ({
      track,
      played_at: new Date(
        daysAgo(day + 1).getTime() + index * 600_000,
      ).toISOString(),
    })),
  ).flat();

const recordPlays = (tracks: any[]) =>
  storeIterationOfLoop(userId, Date.now(), playsOf(tracks));

test("plays of removed songs are kept, and all pages show them", async () => {
  await recordPlays([...removed, known]);
  expect(await InfosModel.countDocuments()).toBe(6 * PLAYS_PER_TRACK);
  const tracks = await TrackModel.find().lean();
  expect(tracks).toHaveLength(6);
  for (const track of tracks.filter(({ id }) => id !== known.id)) {
    // The metadata job asks once if Spotify has the name again.
    expect(track).toMatchObject({ name: "Unknown song", provisional: true });
    expect(track).not.toHaveProperty("lookedUpAt");
    expect(await AlbumModel.exists({ id: track.album })).toBeTruthy();
    expect(await ArtistModel.exists({ id: track.artists[0] })).toBeTruthy();
  }
  for (const play of await InfosModel.find().lean()) {
    expect(play.primaryArtistId).toBeTruthy();
    expect(play.albumId).toBeTruthy();
    expect(play.durationMs).toBeGreaterThanOrEqual(0);
  }

  await updateArtists(userId);
  for (const [page, text] of await openAllPages()) {
    expect(text, page).not.toMatch(/"(name|title|artistName)":(null|"")/);
  }
});

test("the name comes back when Spotify has it again", async () => {
  await recordPlays(removed);
  const album = spotify.album("Back", [
    spotify.artist("Back again", { id: removed[0].artists[0].id }),
  ]);
  const track = spotify.track("Here", album, { id: removed[0].id });
  await recordPlays([track]);
  expect(await TrackModel.findOne({ id: track.id }).lean()).toMatchObject({
    name: "Here",
    album: album.id,
  });
  expect(
    await ArtistModel.findOne({ id: album.artists[0].id }).lean(),
  ).toMatchObject({ name: "Back again" });
});

test("a song that Spotify removes later keeps its name", async () => {
  await recordPlays([known]);
  const nameless = { ...known, name: null, artists: [], album: null };
  spotify.tracks.set(known.id, nameless);
  spotify.playlist("Mine", [nameless, removed[0]]);
  spotify.like(nameless);
  await syncLibrary(userId, { complete: true });
  await storeIterationOfLoop(userId, Date.now(), [
    { track: nameless, played_at: new Date().toISOString() },
  ]);

  expect(await TrackModel.findOne({ id: known.id }).lean()).toMatchObject({
    name: "Known",
  });
  // The other song was never known, so there is nothing to show of it.
  const playlist = await LibraryPlaylistModel.findOne().lean();
  expect(playlist!.items!.map(({ id }) => id)).toEqual([known.id]);
  expect(await InfosModel.countDocuments({ albumId: known.album.id })).toBe(
    PLAYS_PER_TRACK + 1,
  );
});

test("the library leaves out music without a name", async () => {
  const [song] = removed;
  removed.forEach((track) => spotify.like(track));
  spotify.like(known);
  spotify.saveAlbum(song.album);
  spotify.follow(song.artists[0]);
  spotify.playlist("Mine", [...removed, known]);
  spotify.playlist("", [known], { name: null, owner: null });
  await recordPlays([known]);
  await syncLibrary(userId, { complete: true });

  const items = await LibraryItemModel.find().lean();
  expect(items.map(({ id }) => id)).toEqual([known.id]);
  const playlists = await LibraryPlaylistModel.find().lean();
  expect(playlists.map(({ name }) => name)).toEqual([
    "Mine",
    "Playlist without a name",
  ]);
  await openAllPages();
});

/** Stores what older versions of the server stored. */
async function storeIncompleteRows() {
  await recordPlays([known]);
  await ArtistModel.collection.insertMany([
    { id: "nameless", name: null as never, images: [] },
    { id: "named", name: "Named", images: [] },
  ] as never[]);
  await AlbumModel.collection.insertOne({
    id: "nameless",
    name: null,
    artists: ["nameless"],
    images: [],
  } as never);
  const rows = [
    { id: "a", name: null, album: "nameless", artists: ["nameless"] },
    { id: "b", name: null, album: "nameless", artists: ["nameless"] },
    { id: "c", name: "", album: "nameless", artists: ["named"] },
    { id: "d", name: "Song", album: "nameless", artists: ["nameless"] },
    { id: "e", name: "Song", album: null, artists: [] },
  ];
  await TrackModel.collection.insertMany(
    rows.map((row) => ({ ...row, duration_ms: 180_000 })) as never[],
  );
  const { insertedCount } = await InfosModel.collection.insertMany(
    playsOf(rows).map(({ track, played_at }) => ({
      owner: InfosModel.base.Types.ObjectId.createFromHexString(userId),
      id: track.id,
      albumId: track.album ?? "nameless",
      primaryArtistId: track.artists[0] ?? "nameless",
      artistIds: track.artists,
      durationMs: 180_000,
      played_at: new Date(played_at),
    })) as never[],
  );
  expect(insertedCount).toBe(5 * PLAYS_PER_TRACK);
  await LibraryItemModel.insertMany(
    rows.map(({ id }) => ({
      owner: userId,
      kind: "track" as const,
      id,
      addedAt: new Date(),
      firstSeenAt: new Date(),
    })),
  );
  await LibraryPlaylistModel.create({
    owner: userId,
    id: "playlist",
    name: "Mine",
    creatorId: "me",
    own: true,
    snapshotId: "1",
    position: 0,
    total: 7,
    firstSeenAt: new Date(),
    items: [...rows, { id: "not-stored" }, known].map(({ id }) => ({ id })),
  });
}

test("rows without a name from older versions break no page", async () => {
  await storeIncompleteRows();
  await updateArtists(userId);
  const answers = await openAllPages();
  // Songs without a name are different songs.
  const { playlists } = JSON.parse(answers.get("/library/playlists")!);
  expect(playlists).toMatchObject([{ duplicates: 0 }]);
  // "Liked and forgotten" can only show songs that have a name.
  const liked = await getLikedTracks(userId);
  expect(liked.map(({ id }) => id)).toEqual(["d"]);
  const songs = await getSongs({ name: { $in: [null, ""] } });
  expect(new Set(songs.map(({ song }) => song)).size).toBe(3);
});

test("the start of the server completes such rows", async () => {
  await storeIncompleteRows();
  await repairIncompleteCatalog();
  for (const model of [TrackModel, AlbumModel, ArtistModel]) {
    expect(
      await model.collection.countDocuments({ name: { $in: [null, ""] } }),
    ).toBe(0);
  }
  const lost = await TrackModel.findOne({ id: "e" }).lean();
  expect(lost).toMatchObject({ name: "Song", provisional: true });
  expect(await AlbumModel.exists({ id: lost!.album })).toBeTruthy();
  expect(await ArtistModel.exists({ id: lost!.artists[0] })).toBeTruthy();
  for (const [page, text] of await openAllPages()) {
    expect(text, page).not.toMatch(/"(name|title|artistName)":(null|"")/);
  }
});

test("the check at the start stores removed songs completely", async () => {
  await InfosModel.create(
    removed.map((track, index) => ({
      owner: userId,
      id: track.id,
      albumId: "lost",
      primaryArtistId: "lost",
      artistIds: ["lost"],
      durationMs: 1000,
      played_at: daysAgo(index + 1),
    })),
  );
  await Database.fixMissingTrackData();
  const tracks = await TrackModel.find().lean();
  expect(tracks).toHaveLength(removed.length);
  expect(tracks.every(({ name }) => name === "Unknown song")).toBe(true);
});
