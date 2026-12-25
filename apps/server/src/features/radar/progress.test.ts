import { beforeEach, expect, test, vi } from "vitest";

import { createTestUser } from "../../../test/helpers";
import { watch } from "../../../test/radar";
import { RadarIdentityModel } from "../../database/Models";
import { resetJobs, runJob } from "../../jobs/scheduler";
import { updateArtists } from "./artists";
import { identityApi } from "./identities";
import { registerRadarJobs } from "./jobs";
import { getReleasesProgress, isChoosingArtists } from "./progress";
import { releaseApi } from "./releaseSync";

let userId: string;
beforeEach(async () => {
  resetJobs();
  ({ userId } = await createTestUser());
});

test("artists that Deezer does not know count as checked", async () => {
  const known = await watch(userId, "Neon Foxes");
  const unknown = await watch(userId, "Paper Moon");
  await watch(userId, "Quiet Harbour");
  await watch(userId, "Muted One", { choice: "muted" });
  await RadarIdentityModel.create([
    {
      artistId: known,
      name: "Neon Foxes",
      deezerId: "1",
      checkedAt: new Date(),
      releasesCheckedAt: new Date(),
    },
    { artistId: unknown, name: "Paper Moon", checkedAt: new Date() },
  ]);
  expect(await getReleasesProgress(userId)).toMatchObject({
    done: 2,
    total: 3,
    running: false,
    secondsLeft: 7,
  });
});

test("reads releases of the first artists before all artists are found", async () => {
  const favourite = await watch(userId, "Band 0", { score: 100 });
  for (let i = 1; i < 45; i += 1) {
    await watch(userId, `Band ${i}`, { score: 100 - i });
  }
  const steps: string[] = [];
  vi.spyOn(identityApi, "getMusicBrainzArtistsByUrl").mockResolvedValue(
    new Map(),
  );
  vi.spyOn(identityApi, "searchDeezerTracks").mockResolvedValue([]);
  vi.spyOn(identityApi, "searchDeezerArtists").mockImplementation(
    async (name) => {
      steps.push(`find ${name}`);
      return [];
    },
  );
  vi.spyOn(releaseApi, "getDeezerAlbums").mockImplementation(async (id) => {
    steps.push(`read ${id}`);
    return [];
  });
  await RadarIdentityModel.create({
    artistId: favourite,
    name: "Band 0",
    deezerId: "7",
    checkedAt: new Date(),
  });

  registerRadarJobs();
  await runJob("radar.releases");
  const read = steps.indexOf("read 7");
  expect(read).toBeGreaterThan(0);
  expect(read).toBeLessThanOrEqual(20);
  // One run still handles all of them.
  expect(steps).toHaveLength(45);
  expect(await getReleasesProgress(userId)).toMatchObject({
    done: 45,
    total: 45,
  });
});

test("says that the artists of a new user are not chosen yet", async () => {
  expect(await isChoosingArtists(userId)).toBe(true);
  await updateArtists(userId);
  expect(await isChoosingArtists(userId)).toBe(false);
});
