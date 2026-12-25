import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { createLibraryUser } from "../../../test/library";
import { registerJob, resetJobs } from "../../jobs/scheduler";
import { refreshLibrary } from "./jobs";

const run = vi.fn(async () => {});

beforeEach(() => {
  run.mockClear();
  for (const name of ["playlists-update", "radar.artists", "genres.collect"]) {
    registerJob({ name, description: name, everyMs: 60_000, run });
  }
});
afterEach(resetJobs);

test("starts the jobs that need the library after the first complete read only", async () => {
  const { userId } = await createLibraryUser();

  await refreshLibrary(userId);
  await vi.waitFor(() => expect(run).toHaveBeenCalledTimes(3));

  await refreshLibrary(userId);
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(run).toHaveBeenCalledTimes(3);
});
