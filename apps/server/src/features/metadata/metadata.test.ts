import { afterEach, beforeEach, expect, test, vi } from "vitest";

import {
  exportEntry,
  trackIdOf,
  writeExport,
} from "../../../test/exportEntries";
import { createTestUser } from "../../../test/helpers";
import { spotify } from "../../../test/setup";
import {
  AlbumModel,
  ArtistModel,
  InfosModel,
  TrackModel,
} from "../../database/Models";
import { getJobs, resetJobs, runJob } from "../../jobs/scheduler";
import * as oEmbed from "../../tools/apis/spotifyOEmbed";
import { runImporter } from "../../tools/importers/importer";
import { runningImports } from "../../tools/importers/running";
import { METADATA_JOB, registerMetadataJobs } from "./index";
import { DAILY_LOOKUPS } from "./lookups";
import { pickTracksToLookUp } from "./priorities";
import { getMetadataStatus } from "./status";

const image = (url: string) => [{ url, width: 300, height: 300 }];

beforeEach(() => {
  vi.spyOn(oEmbed, "getArtistFromOEmbed").mockImplementation(async (id) => ({
    ...spotify.artist(id, { id }),
    genres: [],
    images: image(`picture of ${id}`),
  }));
  vi.spyOn(oEmbed, "getTrackCoverFromOEmbed").mockImplementation(async (id) =>
    image(`cover of ${id}`),
  );
});

afterEach(() => {
  vi.restoreAllMocks();
  resetJobs();
});

type Play = [track: string, artist: string, album: string, plays: number];

async function importPlays(userId: string, plays: Play[]) {
  let minutes = 0;
  const paths = await writeExport(
    plays.flatMap(([track, artist, album, count]) =>
      Array.from({ length: count }, () => {
        minutes += 10;
        const ts = new Date(Date.UTC(2024, 0, 1, 0, minutes)).toISOString();
        return exportEntry(track, artist, ts, {
          master_metadata_album_album_name: album,
        });
      }),
    ),
  );
  await runImporter(null, "full-privacy", userId, paths, () => {});
}

async function runMetadataJob() {
  registerMetadataJobs();
  await runJob(METADATA_JOB);
  const [job] = await getJobs();
  resetJobs();
  return job!;
}

const lookups = () => spotify.calls.filter((call) => call.path === "/tracks");

test("picks the tracks that complete the most listening time", async () => {
  const { userId } = await createTestUser();
  await importPlays(userId, [
    ["Big 1", "Big", "Big Album", 5],
    ["Big 2", "Big", "Big Album", 4],
    ["Big 3", "Big", "Other Album", 3],
    ["Small", "Small", "Small Album", 4],
    ["Tiny", "Tiny", "Tiny Album", 1],
  ]);
  // One track gives the whole artist, so the next pick is another artist,
  // although the first artist has a track with as many plays.
  expect(await pickTracksToLookUp(3)).toEqual(
    ["Big 1", "Small", "Big 3"].map(trackIdOf),
  );
  expect(await pickTracksToLookUp(100)).toHaveLength(5);
});

test("completes tracks and adds images", async () => {
  const { user, userId } = await createTestUser();
  await importPlays(userId, [
    ["One", "Star", "Hits", 3],
    ["Gone", "Lost", "Nowhere", 1],
  ]);
  const star = spotify.artist("Star");
  spotify.track("One", spotify.album("Hits", [star]));

  expect(await runMetadataJob()).toMatchObject({
    status: "idle",
    lastResult: "1 tracks, 2 covers, 1 artist pictures",
  });
  expect(lookups()).toHaveLength(1);
  expect(await ArtistModel.findOne({ id: star.id }).lean()).toMatchObject({
    images: image(`picture of ${star.id}`),
  });
  // The cover comes from a track, so an album without a real ID gets it too.
  expect(await AlbumModel.findOne({ name: "Nowhere" }).lean()).toMatchObject({
    provisional: true,
    images: image(`cover of ${trackIdOf("Gone")}`),
  });
  expect(await getMetadataStatus(user)).toEqual({
    plays: { total: 4, complete: 3, withAlbum: 3, withArtist: 3 },
    tracks: { total: 2, provisional: 1, unavailable: 1 },
    albums: { total: 2, provisional: 1, withoutImage: 0 },
    artists: { total: 2, provisional: 1, withoutImage: 1 },
    lookups: { lastDay: 2, perDay: DAILY_LOOKUPS },
    quotaBlockedUntil: null,
  });

  // Spotify is not asked again for the track that it does not know.
  await runMetadataJob();
  expect(lookups()).toHaveLength(1);
});

test("keeps the ID of the plays when Spotify answers with another", async () => {
  const { userId } = await createTestUser();
  await importPlays(userId, [["One", "Star", "Hits", 1]]);
  const track = spotify.track(
    "One",
    spotify.album("Hits", [spotify.artist("Star")]),
  );
  spotify.tracks.set(track.id, { ...track, id: "relinked" });
  await runMetadataJob();
  expect(await TrackModel.find().lean()).toMatchObject([
    { id: track.id, uri: track.uri, name: "One" },
  ]);
  expect(await TrackModel.countDocuments({ provisional: true })).toBe(0);
  expect(await InfosModel.countDocuments({ id: track.id })).toBe(1);
});

test("stops at its share of the daily quota", async () => {
  const { userId } = await createTestUser();
  await importPlays(userId, [["One", "Star", "Hits", 1]]);
  await TrackModel.insertMany(
    Array.from({ length: DAILY_LOOKUPS }, (_, i) => ({
      id: `old${i}`,
      name: "Old",
      artists: ["a"],
      album: "b",
      lookedUpAt: new Date(),
    })),
  );
  await runMetadataJob();
  expect(lookups()).toHaveLength(0);
});

test("looks nothing up while an import runs, and starts after it", async () => {
  const { userId } = await createTestUser();
  await importPlays(userId, [["One", "Star", "Hits", 1]]);
  runningImports.set("another user", "full-privacy");
  try {
    await runMetadataJob();
    expect(lookups()).toHaveLength(0);
  } finally {
    runningImports.clear();
  }
  registerMetadataJobs();
  await importPlays(userId, [["Two", "Star", "Hits", 1]]);
  await vi.waitFor(async () => {
    expect((await getJobs())[0]).toMatchObject({
      status: "idle",
      lastResult: expect.any(String),
    });
    expect(lookups()).toHaveLength(1);
  });
});

test("still adds images when Spotify fails", async () => {
  const { userId } = await createTestUser();
  await importPlays(userId, [["One", "Star", "Hits", 1]]);
  spotify.failNext("GET", /tracks/, 500);
  expect(await runMetadataJob()).toMatchObject({ status: "failed" });
  expect((await AlbumModel.findOne().lean())!.images).toHaveLength(1);
});

test("stops without an error when the quota is used up", async () => {
  const { user, userId } = await createTestUser();
  await importPlays(userId, [["One", "Star", "Hits", 1]]);
  spotify.failNext("GET", /tracks/, 429, {
    headers: { "Retry-After": "3600" },
    body: { error: { status: 429, reason: "QUOTA_EXCEEDED" } },
  });
  expect(await runMetadataJob()).toMatchObject({
    status: "idle",
    lastResult: "0 tracks, 1 covers, 0 artist pictures",
  });
  const { quotaBlockedUntil } = await getMetadataStatus(user);
  expect(quotaBlockedUntil!.getTime()).toBeGreaterThan(Date.now());
});
