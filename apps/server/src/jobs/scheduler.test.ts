import { afterEach, expect, test, vi } from "vitest";

import { JobStateModel } from "../database/Models";
import {
  getJobs,
  registerJob,
  requestJob,
  resetJobs,
  runJob,
  startScheduler,
} from "./scheduler";

afterEach(resetJobs);

const job = (run: () => Promise<string | void>, everyMs = 60_000) => ({
  name: "test",
  description: "Test job",
  everyMs,
  run,
});

test("stores the result of a run, and the error of a failed one", async () => {
  const run = vi.fn<() => Promise<string>>();
  registerJob(job(run));

  run.mockResolvedValueOnce("3 items");
  await runJob("test");
  expect((await getJobs())[0]).toMatchObject({
    status: "idle",
    lastResult: "3 items",
  });

  run.mockRejectedValueOnce(new Error("broken"));
  await runJob("test");
  expect((await getJobs())[0]).toMatchObject({
    status: "failed",
    lastError: "broken",
  });
});

test("does not run the same job twice at a time", async () => {
  let finish = () => {};
  const run = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
  registerJob(job(run));

  const first = runJob("test");
  await vi.waitFor(() => expect(run).toHaveBeenCalledTimes(1));
  expect(await runJob("test")).toBe(false);
  finish();
  await first;
});

test("runs a job once more if it is requested during a run", async () => {
  let finish = () => {};
  const run = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
  registerJob(job(run));

  requestJob("test");
  await vi.waitFor(() => expect(run).toHaveBeenCalledTimes(1));
  requestJob("test");
  requestJob("test");
  expect(run).toHaveBeenCalledTimes(1);
  finish();
  await vi.waitFor(() => expect(run).toHaveBeenCalledTimes(2));
  finish();
  await vi.waitFor(async () =>
    expect((await getJobs())[0]?.status).toBe("idle"),
  );
  expect(run).toHaveBeenCalledTimes(2);
});

test("starts only jobs whose interval is over", async () => {
  const due = vi.fn(async () => {});
  const recent = vi.fn(async () => {});
  registerJob(job(due));
  registerJob({ ...job(recent), name: "recent" });
  await JobStateModel.create({
    name: "recent",
    lastStartedAt: new Date(Date.now() - 1000),
  });

  startScheduler();
  await vi.waitFor(() => expect(due).toHaveBeenCalledTimes(1));
  expect(recent).not.toHaveBeenCalled();
});
