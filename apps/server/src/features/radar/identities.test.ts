import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { createTestUser } from "../../../test/helpers";
import { watch } from "../../../test/radar";
import { RadarIdentityModel } from "../../database/Models";
import { resetJobs, runJob } from "../../jobs/scheduler";
import { identifyArtists, identityApi } from "./identities";
import { registerRadarJobs } from "./jobs";
import { releaseApi } from "./releaseSync";

const search = vi.spyOn(identityApi, "searchDeezerArtists");
let userId: string;

beforeEach(async () => {
  search.mockReset();
  search.mockImplementation(async (name) => {
    if (name.startsWith("Rejected")) {
      throw new Error("Deezer answered 400");
    }
    return [];
  });
  vi.spyOn(identityApi, "getMusicBrainzArtistsByUrl").mockResolvedValue(
    new Map(),
  );
  ({ userId } = await createTestUser());
});
afterEach(resetJobs);

const DAY_MS = 24 * 60 * 60 * 1000;
const identify = (now: Date) =>
  identifyArtists({ now, maxMs: 10_000 }).then(({ left }) => left);
const getAsked = () => search.mock.calls.map(([name]) => name);

test("one rejected artist stops neither the others nor the releases", async () => {
  await watch(userId, "Rejected", { score: 90 });
  await watch(userId, "Neon Foxes");
  const known = await watch(userId, "Paper Moon", { score: 50 });
  await RadarIdentityModel.create({
    artistId: known,
    name: "Paper Moon",
    deezerId: "2",
    checkedAt: new Date(),
  });
  const getAlbums = vi
    .spyOn(releaseApi, "getDeezerAlbums")
    .mockResolvedValue([]);
  registerRadarJobs();
  await runJob("radar.releases");
  expect(getAsked()).toEqual(["Rejected", "Neon Foxes"]);
  expect(getAlbums).toHaveBeenCalledWith("2");
});

test("asks again for a rejected artist after a day", async () => {
  await watch(userId, "Rejected");
  const now = new Date();
  expect(await identify(now)).toBe(0);
  await identify(new Date(now.getTime() + DAY_MS / 2));
  expect(search).toHaveBeenCalledTimes(1);
  await identify(new Date(now.getTime() + DAY_MS));
  expect(search).toHaveBeenCalledTimes(2);
});

test("stops while Deezer rejects everything, and goes on next time", async () => {
  for (let i = 0; i < 6; i += 1) {
    await watch(userId, `Rejected ${i}`, { score: 90 - i });
  }
  await watch(userId, "Neon Foxes");
  const now = new Date();
  expect(await identify(now)).toBe(2);
  expect(await identify(now)).toBe(0);
  expect(getAsked().at(-1)).toBe("Neon Foxes");
});
