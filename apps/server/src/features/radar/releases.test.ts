import { beforeEach, describe, expect, test, vi } from "vitest";

import { createLibraryUser, daysAgo, play } from "../../../test/library";
import { watch } from "../../../test/radar";
import { spotify } from "../../../test/setup";
import { RadarIdentityModel, RadarReleaseModel } from "../../database/Models";
import { DeezerAlbumDetails } from "../../tools/apis/deezerApi";
import { getActivities, undoActivity } from "../activity";
import { syncLibrary } from "../library/sync";
import { addReleaseToPlaylist, saveRelease } from "./releaseActions";
import { getArtistReleases, getReleasesPage, markReleases } from "./releases";
import { checkReleases, linkToSpotify, releaseApi } from "./releaseSync";
import { addDays, toDay } from "./time";

const FOXES = { id: 1, name: "Neon Foxes" };
const MOON = { id: 2, name: "Paper Moon" };
const today = toDay(new Date());

let albums: DeezerAlbumDetails[] = [];
const release = (
  id: number,
  title: string,
  daysOld: number,
  changes: Partial<DeezerAlbumDetails> = {},
): DeezerAlbumDetails => ({
  id,
  title,
  link: `https://www.deezer.com/album/${id}`,
  release_date: addDays(today, -daysOld),
  record_type: "album",
  nb_tracks: 2,
  artist: FOXES,
  contributors: [FOXES],
  ...changes,
});

releaseApi.getDeezerAlbums = async (artistId) =>
  albums.filter(({ artist: main, contributors }) =>
    [main, ...(contributors ?? [])].some(({ id }) => String(id) === artistId),
  );
releaseApi.getDeezerAlbum = async (id) =>
  albums.find((album) => String(album.id) === id);

let userId: string;
let artist: any;
beforeEach(async () => {
  albums = [];
  ({ userId } = await createLibraryUser());
  artist = spotify.artist(FOXES.name);
  const artistId = await watch(userId, FOXES.name, { artistId: artist.id });
  await RadarIdentityModel.create({
    artistId,
    name: FOXES.name,
    deezerId: String(FOXES.id),
    checkedAt: new Date(),
  });
});

const collect = () => checkReleases({ maxMs: 10_000 });
const getReleases = async (days = 30) =>
  (await getReleasesPage(userId, { days })).releases;

describe("collecting releases", () => {
  test("stores new ones once and checks an artist once a day", async () => {
    albums = [release(1, "Glass Rivers", 3), release(2, "Old", 4000)];
    expect(await collect()).toEqual({ checked: 1, added: 1, left: 0 });
    expect(await collect()).toEqual({ checked: 0, added: 0, left: 0 });
    expect(await getReleases()).toMatchObject([
      {
        title: "Glass Rivers",
        type: "album",
        announced: false,
        reason: { artist: "Neon Foxes" },
        spotifyUrl: expect.stringContaining("/search/"),
      },
    ]);
  });

  test("starts with the most important artist and goes on later", async () => {
    const artistId = await watch(userId, MOON.name, { score: 90 });
    await RadarIdentityModel.create({
      artistId,
      name: MOON.name,
      deezerId: String(MOON.id),
      checkedAt: new Date(),
    });
    const asked: string[] = [];
    const getAlbums = vi
      .spyOn(releaseApi, "getDeezerAlbums")
      .mockImplementation(async (id) => {
        asked.push(id);
        await new Promise((resolve) => setTimeout(resolve, 60));
        return [];
      });
    expect(await checkReleases({ maxMs: 40 })).toMatchObject({ left: 1 });
    expect(await checkReleases({ maxMs: 40 })).toMatchObject({ left: 0 });
    expect(asked).toEqual(["2", "1"]);
    getAlbums.mockRestore();
  });
});

describe("the list of releases", () => {
  test("shows versions of one release once", async () => {
    albums = [
      release(1, "Glass Rivers", 3),
      release(2, "Glass Rivers", 3, { explicit_lyrics: true }),
      release(3, "Glass Rivers (Deluxe Edition)", 1),
    ];
    await collect();
    expect(await RadarReleaseModel.countDocuments()).toBe(3);
    const releases = await getReleases();
    expect(releases.filter(({ isNewEdition }) => !isNewEdition)).toHaveLength(
      1,
    );
  });

  test("marks announced releases, guest parts and new editions", async () => {
    albums = [
      release(1, "Tomorrow", -20),
      release(2, "Night Bus (feat. Neon Foxes)", 2, {
        record_type: "single",
        artist: MOON,
        contributors: [MOON, FOXES],
      }),
      release(3, "Glass Rivers (10 Year Anniversary Edition)", 5),
    ];
    await collect();
    const byTitle = Object.fromEntries(
      (await getReleases()).map((entry) => [entry.title.split(" ")[0], entry]),
    );
    expect(byTitle.Tomorrow).toMatchObject({ announced: true });
    expect(byTitle.Night).toMatchObject({
      isFeature: true,
      reason: { artist: "Neon Foxes" },
      artists: [{ name: "Paper Moon" }, { name: "Neon Foxes" }],
    });
    expect(byTitle.Glass).toMatchObject({ isNewEdition: true });
  });

  test("does not trust a page with the releases of several artists", async () => {
    albums = Array.from({ length: 20 }, (_, i) => release(i + 1, `No ${i}`, i));
    await collect();
    expect(await getReleases()).toEqual([]);
    await RadarReleaseModel.updateOne(
      { title: "No 3" },
      { spotify: { albumId: "album", images: [], totalTracks: 1 } },
    );
    expect(await getReleases()).toMatchObject([{ title: "No 3" }]);
  });

  test("leaves out an old catalogue that comes again on one day", async () => {
    albums = [
      ...Array.from({ length: 6 }, (_, i) => release(i + 1, `Old ${i}`, 10)),
      release(9, "Glass Rivers", 2),
    ];
    await collect();
    const releases = await getReleases();
    expect(releases.map(({ title }) => title)).toEqual(["Glass Rivers"]);
  });

  test("remembers what the user has seen", async () => {
    albums = [release(1, "Glass Rivers", 3)];
    await collect();
    const { id } = (await getReleases())[0]!;
    await markReleases(userId, [id], true);
    expect(await getReleases()).toMatchObject([{ seen: true }]);
    await markReleases(userId, [id], false);
    expect(await getReleases()).toMatchObject([{ seen: false }]);
  });

  test("shows the releases of one artist", async () => {
    albums = [release(1, "Glass Rivers", 100)];
    await collect();
    const releases = await getArtistReleases(userId, artist.id);
    expect(releases.map(({ title }) => title)).toEqual(["Glass Rivers"]);
  });
});

describe("with Spotify", () => {
  let album: any;
  let second: any;
  beforeEach(async () => {
    album = spotify.album("Glass Rivers", [artist]);
    spotify.track("One", album);
    second = spotify.track("Two", album);
    spotify.playlist("Mix", [second]);
    spotify.like(second);
    await syncLibrary(userId);
    albums = [release(1, "Glass Rivers", 3)];
    await collect();
    expect(await linkToSpotify()).toBe(1);
  });
  const getId = async () => (await getReleases())[0]!.id;

  test("finds the release and knows that it was played", async () => {
    expect(await getReleases()).toMatchObject([
      { spotifyId: album.id, listened: false },
    ]);
    await play(userId, second.id, [daysAgo(1)]);
    expect(await getReleases()).toMatchObject([{ listened: true }]);
  });

  test("drops a release by somebody else with the name", async () => {
    const namesake = spotify.artist(FOXES.name, { id: "another-neon-foxes" });
    spotify.album("Moos", [namesake]);
    albums = [release(2, "Moos", 1)];
    await RadarIdentityModel.updateMany(
      {},
      { $unset: { releasesCheckedAt: 1 } },
    );
    await collect();
    expect((await getReleases()).map(({ title }) => title)).toEqual(["Moos"]);
    expect(await linkToSpotify()).toBe(0);
    expect(await getReleases()).toEqual([]);
  });

  test("saves the release, with undo", async () => {
    expect(await saveRelease(userId, await getId())).toEqual({ saved: true });
    const { items } = await getActivities(userId, { limit: 5 });
    await undoActivity(userId, items[0]!._id.toString());
    expect(await saveRelease(userId, await getId())).toEqual({ saved: true });
    expect(await saveRelease(userId, await getId())).toEqual({ saved: false });
  });

  test("undo keeps an album that the user saved again", async () => {
    await saveRelease(userId, await getId());
    const { items } = await getActivities(userId, { limit: 5 });
    // Removed and saved again at Spotify, an hour later.
    spotify.savedAlbums = [];
    spotify.saveAlbum(album, daysAgo(-1 / 24).toISOString());
    await syncLibrary(userId);
    await undoActivity(userId, items[0]!._id.toString());
    expect(spotify.savedAlbums.map(({ id }) => id)).toEqual([album.id]);
  });

  test("does not wait when Spotify limits changes of a playlist", async () => {
    const [playlist] = [...spotify.playlists.values()];
    const id = await getId();
    const { id: playlistId } = playlist!.meta;
    const useUpQuota = (method: string) =>
      spotify.failNext(method, /^\/playlists\//, 429, {
        headers: { "Retry-After": "1" },
        body: { error: { status: 429, reason: "QUOTA_EXCEEDED" } },
      });
    // The quota comes back after a second.
    const waitForQuota = () =>
      new Promise((resolve) => setTimeout(resolve, 1100));

    useUpQuota("POST");
    await expect(
      addReleaseToPlaylist(userId, id, playlistId),
    ).rejects.toMatchObject({ code: "BUSY" });
    await waitForQuota();
    await addReleaseToPlaylist(userId, id, playlistId);

    const { items } = await getActivities(userId, { limit: 5 });
    useUpQuota("DELETE");
    await expect(
      undoActivity(userId, items[0]!._id.toString()),
    ).rejects.toMatchObject({ code: "BUSY" });
    await waitForQuota();
    await undoActivity(userId, items[0]!._id.toString());
    expect(playlist!.items).toHaveLength(1);
  });

  test("adds only songs that the playlist does not have", async () => {
    const [playlist] = [...spotify.playlists.values()];
    const id = await getId();
    expect(await addReleaseToPlaylist(userId, id, playlist!.meta.id)).toEqual({
      added: 1,
    });
    await expect(
      addReleaseToPlaylist(userId, id, playlist!.meta.id),
    ).rejects.toMatchObject({ code: "NOTHING_TO_ADD" });
  });
});
