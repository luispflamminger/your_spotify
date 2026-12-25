import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { createTestUser } from "../../../test/helpers";
import { ArtistModel, InfosModel } from "../../database/Models";
import { registerJob, resetJobs, runJob } from "../../jobs/scheduler";
import { UNKNOWN_ARTIST } from "../../spotify/unknownNames";
import { getArtistsToCheck, Sources } from "./enrichment";
import { collectGenres, GENRES_JOB, onGenresUpdated } from "./jobs";
import { getGenresProgress } from "./progress";

const nothing = async () => [];
const api: Sources = {
  getDeezerAlbumGenres: nothing,
  getDeezerRelatedArtists: nothing,
  searchDeezerTracks: nothing,
  findListenBrainzRecordings: nothing,
  getListenBrainzArtists: nothing,
  getListenBrainzCountries: async () => new Map(),
  getListenBrainzSimilarArtists: nothing,
  getWikidataArtists: async (_key, ids) =>
    ids.map((id) => ({
      wikidataId: `Q-${id}`,
      spotifyIds: [id],
      deezerIds: [],
      mbids: [],
      genres: ["jazz"],
      countries: [],
      languages: [],
    })),
};

let userId: string;
beforeEach(async () => {
  ({ userId } = await createTestUser());
});
afterEach(resetJobs);

/** The first artist gets the most plays. */
async function addPlayedArtists(owner: string, prefix: string, count: number) {
  const ids = Array.from({ length: count }, (_, index) => `${prefix}${index}`);
  await ArtistModel.create(ids.map((id) => ({ id, name: `Artist ${id}` })));
  await InfosModel.insertMany(
    ids.flatMap((id, index) =>
      Array.from({ length: count - index }, (_, play) => ({
        owner,
        id: `song-${id}`,
        albumId: "album",
        primaryArtistId: id,
        artistIds: [id],
        durationMs: 60_000,
        played_at: new Date(Date.UTC(2026, 0, 1 + index, 0, play)),
      })),
    ),
  );
}

test("the first genres come long before all artists are done", async () => {
  await addPlayedArtists(userId, "a", 120);
  const seen: number[] = [];
  onGenresUpdated(async () => {
    seen.push((await getGenresProgress(userId)).withGenres);
  });

  expect(await getGenresProgress(userId)).toMatchObject({
    done: 0,
    total: 120,
    withGenres: 0,
    running: false,
    secondsLeft: 60,
  });
  expect(await collectGenres({ maxMs: 60_000, api })).toMatchObject({
    left: 0,
    withGenres: 120,
  });
  await vi.waitFor(() => expect(seen.length).toBeGreaterThan(1));
  expect(seen[0]).toBe(100);
  expect(await getGenresProgress(userId)).toEqual({
    done: 120,
    total: 120,
    withGenres: 120,
    running: false,
  });
});

test("artists without a name do not keep the progress from its end", async () => {
  await addPlayedArtists(userId, "a", 2);
  await ArtistModel.updateOne({ id: "a1" }, { name: UNKNOWN_ARTIST });
  await collectGenres({ maxMs: 60_000, api });

  expect(await getArtistsToCheck()).toEqual([]);
  expect(await getGenresProgress(userId)).toMatchObject({ done: 1, total: 1 });
});

test("a new user does not wait for the long history of another one", async () => {
  await addPlayedArtists(userId, "a", 40);
  const { userId: newUser } = await createTestUser("new");
  await addPlayedArtists(newUser, "b", 3);

  const queue = await getArtistsToCheck();
  expect(queue.slice(0, 6).toSorted()).toEqual([
    "a0",
    "a1",
    "a2",
    "b0",
    "b1",
    "b2",
  ]);
  // Only the artists in front of the last own one count.
  expect((await getGenresProgress(newUser)).secondsLeft).toBeLessThanOrEqual(6);
});

test("measures the speed of the current run, and says when the next one starts", async () => {
  await addPlayedArtists(userId, "a", 30);
  registerJob({
    name: GENRES_JOB,
    description: "",
    everyMs: 60 * 60 * 1000,
    run: async () => {
      await collectGenres({ maxMs: 0, api });
      const waiting = await getGenresProgress(userId);
      expect(waiting).toMatchObject({ done: 0, total: 30, running: true });
      expect(waiting.nextRunAt).toBeUndefined();
    },
  });
  const start = Date.now();
  await runJob(GENRES_JOB);

  const { running, nextRunAt } = await getGenresProgress(userId);
  expect(running).toBe(false);
  expect(nextRunAt!.getTime()).toBeGreaterThanOrEqual(start + 60 * 60 * 1000);
});
