import { afterEach, expect, test } from "vitest";

import { describeProgress, Progress } from "./progress";
import { registerJob, resetJobs, runJob } from "./scheduler";

afterEach(resetJobs);

/** The progress while the job runs since 100 ms. */
async function measure(doneInRun: number) {
  let progress: Progress | undefined;
  registerJob({
    name: "test",
    description: "",
    everyMs: 60_000,
    run: async () => {
      await new Promise((resolve) => setTimeout(resolve, 100));
      progress = await describeProgress({
        job: "test",
        done: 20,
        total: 1020,
        ahead: 1000,
        secondsEach: 5,
        countSince: async () => doneInRun,
      });
    },
  });
  await runJob("test");
  return progress!;
}

test("uses the speed of the run when enough is done", async () => {
  // 20 in a bit more than 0.1 s, so 1000 take at least 5 s.
  const { secondsLeft } = await measure(20);
  expect(secondsLeft).toBeGreaterThanOrEqual(5);
  expect(secondsLeft).toBeLessThan(500);
});

test("uses the usual speed at the start of a run", async () => {
  expect(await measure(3)).toEqual({
    done: 20,
    total: 1020,
    running: true,
    secondsLeft: 5000,
  });
});
