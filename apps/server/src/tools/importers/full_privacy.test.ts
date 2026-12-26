import { access } from "fs/promises";

import { afterEach, expect, test, vi } from "vitest";

import {
  exportEntry,
  trackIdOf,
  writeExport,
} from "../../../test/exportEntries";
import { createTestUser } from "../../../test/helpers";
import { spotify } from "../../../test/setup";
import { addPlays, blacklistArtist } from "../../database";
import {
  AlbumModel,
  ArtistModel,
  ImporterStateModel,
  InfosModel,
  SkipModel,
  TrackModel,
  UserModel,
} from "../../database/Models";
import { Infos } from "../../database/schemas/info";
import { getJobs, registerJob, resetJobs } from "../../jobs/scheduler";
import { upsertCatalogFromSpotifyTracks } from "../../spotify/catalog";
import { isLocalId, localAlbumId, localArtistId } from "../../spotify/localIds";
import { deleteUser } from "../user";
import { resumeImportsAtStart, runImporter } from "./importer";

afterEach(() => vi.restoreAllMocks());

async function importFiles(
  userId: string,
  paths: string[],
  existingStateId: string | null = null,
) {
  const started = vi.fn<(success: boolean) => void>();
  await runImporter(existingStateId, "full-privacy", userId, paths, started);
  expect(started).toHaveBeenCalledTimes(1);
  return started.mock.calls[0]![0];
}

const plays = () => InfosModel.find().sort({ played_at: 1 }).lean();

const minute = (n: number) =>
  new Date(Date.UTC(2024, 0, 1, 0, n)).toISOString();

test("an import starts the search for genres", async () => {
  const { userId } = await createTestUser();
  const run = vi.fn(async () => {});
  registerJob({
    name: "genres.collect",
    description: "Test job",
    everyMs: 60_000,
    run,
  });
  try {
    const paths = await writeExport([exportEntry("One", "Artist", minute(0))]);
    expect(await importFiles(userId, paths)).toBe(true);
    await vi.waitFor(() => expect(run).toHaveBeenCalledTimes(1));
    await vi.waitFor(async () =>
      expect((await getJobs())[0]).toMatchObject({ status: "idle" }),
    );
  } finally {
    resetJobs();
  }
});

test("stores plays without a Spotify request", async () => {
  const { userId } = await createTestUser();
  const paths = await writeExport([
    exportEntry("One", "Artist", minute(0)),
    exportEntry("Two", "Artist", minute(4), { ms_played: 180_000 }),
    exportEntry("Two", "Artist", minute(5), {
      ms_played: 5_000,
      reason_end: "fwdbtn",
    }),
  ]);
  expect(await importFiles(userId, paths)).toBe(true);

  expect(spotify.calls).toEqual([]);
  const artistId = localArtistId("Artist");
  const albumId = localAlbumId("Artist", "Artist Album");
  const [first, second] = await plays();
  expect(first).toMatchObject({
    id: trackIdOf("One"),
    albumId,
    primaryArtistId: artistId,
    artistIds: [artistId],
    durationMs: 200_000,
    msPlayed: 200_000,
    platform: "ios",
    country: "DE",
    reasonEnd: "trackdone",
  });
  expect(second).toMatchObject({ durationMs: 180_000 });
  expect(await InfosModel.countDocuments()).toBe(2);
  expect(await SkipModel.find().lean()).toMatchObject([
    { id: trackIdOf("Two"), msPlayed: 5_000, reasonEnd: "fwdbtn" },
  ]);

  expect(await ArtistModel.find().lean()).toMatchObject([
    { id: artistId, name: "Artist", provisional: true, images: [] },
  ]);
  expect(await AlbumModel.find().lean()).toMatchObject([
    { id: albumId, artists: [artistId], provisional: true },
  ]);
  expect(await TrackModel.countDocuments({ provisional: true })).toBe(2);

  const user = await UserModel.findById(userId).select("+tracks").lean();
  expect(user!.firstListenedAt).toEqual(new Date(minute(0)));
  expect(user!.tracks).toEqual([]);
  expect(await ImporterStateModel.findOne().lean()).toMatchObject({
    status: "success",
    current: 3,
    total: 3,
  });
  // The files have personal data, so they must not stay.
  await expect(access(paths[0]!)).rejects.toThrow();
});

test("importing the same history again changes nothing", async () => {
  const { userId } = await createTestUser();
  const entries = [
    exportEntry("One", "Artist", minute(0)),
    exportEntry("One", "Artist", minute(10)),
    exportEntry("Two", "Artist", minute(20), { ms_played: 1000 }),
  ];
  await importFiles(userId, await writeExport(entries, entries));
  const before = [await plays(), await SkipModel.find().lean()];
  await importFiles(userId, await writeExport(entries));
  expect([await plays(), await SkipModel.find().lean()]).toEqual(before);
  expect(before[0]).toHaveLength(2);
  expect(before[1]).toHaveLength(1);
});

test("adds the details to a recorded play instead of a second play", async () => {
  const { userId } = await createTestUser();
  const artist = spotify.artist("Artist");
  const track = spotify.track("One", spotify.album("Real Album", [artist]));
  await upsertCatalogFromSpotifyTracks([track]);
  await addPlays(userId, [
    {
      id: track.id,
      albumId: track.album.id,
      primaryArtistId: artist.id,
      artistIds: [artist.id],
      durationMs: track.duration_ms,
      played_at: new Date(Date.parse(minute(1)) + 400),
      shuffle: true,
    },
  ]);
  await importFiles(
    userId,
    await writeExport([
      // Two exported plays match the recorded one: the closest one counts.
      exportEntry(
        "One",
        "Artist",
        new Date(Date.parse(minute(1)) - 50_000).toISOString(),
        { platform: "windows" },
      ),
      exportEntry("One", "Artist", minute(1), { ms_played: 100_000 }),
    ]),
  );
  const stored = await plays();
  expect(stored).toHaveLength(1);
  expect(stored[0]).toMatchObject({
    albumId: track.album.id,
    durationMs: 180_000,
    msPlayed: 100_000,
    platform: "ios",
    // Was stored already.
    shuffle: true,
  });
});

test("uses stored artists and albums with the same name", async () => {
  const { userId } = await createTestUser();
  const same1 = spotify.artist("Same", { id: "artistOne" });
  const same2 = spotify.artist("Same", { id: "artistTwo" });
  const first = spotify.album("First", [same1]);
  const second = spotify.album("Second", [same2]);
  await upsertCatalogFromSpotifyTracks([
    spotify.track("A", first),
    spotify.track("B", second),
    spotify.track("C", second),
  ]);
  const album = (name: string) => ({ master_metadata_album_album_name: name });
  await importFiles(
    userId,
    await writeExport([
      exportEntry("X", "SAME", minute(0), album("first ")),
      exportEntry("Y", "Same", minute(10), album("Second")),
      exportEntry("Z", "Same", minute(20), album("Third")),
    ]),
  );
  const [x, y, z] = await plays();
  expect(x).toMatchObject({ primaryArtistId: "artistOne", albumId: first.id });
  expect(y).toMatchObject({ primaryArtistId: "artistTwo", albumId: second.id });
  // No album to tell them apart: the artist with more tracks.
  expect(z!.primaryArtistId).toBe("artistTwo");
  expect(isLocalId(z!.albumId)).toBe(true);
  expect(await ArtistModel.countDocuments()).toBe(2);
});

test("marks plays of blacklisted artists", async () => {
  const { userId } = await createTestUser();
  await blacklistArtist(userId, localArtistId("Hidden"));
  await importFiles(
    userId,
    await writeExport([
      exportEntry("One", "Hidden", minute(0)),
      exportEntry("Two", "Shown", minute(10)),
    ]),
  );
  const [hidden, shown] = await plays();
  expect(hidden!.blacklistedBy).toEqual(["artist"]);
  expect(shown!.blacklistedBy).toBeUndefined();
});

test("continues after a crash, without lost or double plays", async () => {
  const { userId } = await createTestUser();
  const entries = Array.from({ length: 2500 }, (_, i) =>
    exportEntry(`Track ${i % 700}`, `Artist ${i % 90}`, minute(i * 5)),
  );
  const paths = await writeExport(entries.slice(0, 1200), entries.slice(1200));

  type InsertPlays = (docs: Infos[], options: object) => Promise<unknown>;
  const insertMany = InfosModel.insertMany.bind(InfosModel) as InsertPlays;
  let calls = 0;
  const insertOrCrash: InsertPlays = async (docs, options) => {
    calls += 1;
    if (calls === 3) {
      // Half of the batch is stored when the server stops.
      await insertMany(docs.slice(0, docs.length / 2), options);
      throw new Error("crash");
    }
    return insertMany(docs, options);
  };
  vi.spyOn(InfosModel, "insertMany").mockImplementation(insertOrCrash as never);

  await importFiles(userId, paths);
  const state = await ImporterStateModel.findOne().lean();
  expect(state).toMatchObject({ status: "failure", current: 1200 });
  expect(await InfosModel.countDocuments()).toBe(1700);

  // The server starts again.
  await ImporterStateModel.updateOne({}, { status: "progress" });
  await resumeImportsAtStart();
  await vi.waitFor(
    async () =>
      expect(await ImporterStateModel.findOne().lean()).toMatchObject({
        status: "success",
        current: 2500,
      }),
    { timeout: 10_000, interval: 100 },
  );
  expect(await InfosModel.countDocuments()).toBe(2500);
  expect(await TrackModel.countDocuments()).toBe(700);
});

test("takes over an import that an older version started", async () => {
  const { user, userId } = await createTestUser();
  const paths = await writeExport([
    exportEntry("One", "Artist", minute(0)),
    exportEntry("Two", "Artist", minute(10)),
  ]);
  const state = await ImporterStateModel.create({
    user: user._id,
    type: "full-privacy",
    status: "failure",
    metadata: paths,
    playOrder: "newest-first",
    current: 1,
    total: 2,
  } as object);
  expect(await importFiles(userId, paths, state._id.toString())).toBe(true);
  expect(await InfosModel.countDocuments()).toBe(2);
  const after = await ImporterStateModel.findById(state._id).lean();
  expect(after).toMatchObject({ status: "success", method: "bulk" });
  expect(after).not.toHaveProperty("playOrder");
});

test("starts again when an older version ran in between", async () => {
  const { user, userId } = await createTestUser();
  const paths = await writeExport([
    exportEntry("One", "Artist", minute(0)),
    exportEntry("Two", "Artist", minute(10)),
  ]);
  // The older version keeps `method`, but counts from the newest play.
  const state = await ImporterStateModel.create({
    user: user._id,
    type: "full-privacy",
    status: "failure",
    metadata: paths,
    method: "bulk",
    playOrder: "newest-first",
    current: 2,
    total: 2,
  } as object);
  expect(await importFiles(userId, paths, state._id.toString())).toBe(true);
  expect(await InfosModel.countDocuments()).toBe(2);
  expect(await ImporterStateModel.findOne().lean()).not.toHaveProperty(
    "playOrder",
  );
});

test("keeps its tracks when another user is deleted meanwhile", async () => {
  const { userId } = await createTestUser();
  const { userId: otherId } = await createTestUser("other");
  const paths = await writeExport(
    Array.from({ length: 1500 }, (_, i) =>
      exportEntry(`Track ${i}`, "Artist", minute(i * 5)),
    ),
  );
  const insertMany = InfosModel.insertMany.bind(InfosModel);
  let deletion: Promise<void> | undefined;
  vi.spyOn(InfosModel, "insertMany").mockImplementation(((
    ...args: Parameters<typeof insertMany>
  ) => {
    // Waits for the lock, so it runs between the two batches.
    deletion ??= deleteUser(otherId);
    return insertMany(...args);
  }) as never);
  await importFiles(userId, paths);
  await deletion;
  expect(await UserModel.countDocuments()).toBe(1);
  expect(await InfosModel.countDocuments()).toBe(1500);
  expect(await TrackModel.countDocuments()).toBe(1500);
});

test("refuses files that are not a streaming history", async () => {
  const { userId } = await createTestUser();
  const paths = await writeExport([{ something: "else" }]);
  expect(await importFiles(userId, paths)).toBe(false);
  expect(await ImporterStateModel.countDocuments()).toBe(0);
});
