import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { createLibraryUser } from "../../../test/library";
import { registerJob, resetJobs } from "../../jobs/scheduler";
import { refreshLibrary } from "./jobs";

const run = vi.fn(async () => {});

beforeEach(() => {
  run.mockClear();
  for (const name of ["playlists-update", "radar.artists"]) {
    registerJob({ name, description: name, everyMs: 60_000, run });
  }
});
afterEach(resetJobs);

test("starts the daily jobs after the first complete read only", async () => {
  const { userId } = await createLibraryUser();

  await refreshLibrary(userId);
  await vi.waitFor(() => expect(run).toHaveBeenCalledTimes(2));

  await refreshLibrary(userId);
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(run).toHaveBeenCalledTimes(2);
});
