import { JobStateModel } from "../database/Models";
import { logger } from "../tools/logger";

export interface Job {
  /** Unique and stable: the last run is stored under this name. */
  name: string;
  /** Shown to the user. */
  description: string;
  everyMs: number;
  /** Does the work and returns a short result for the settings page. */
  run: () => Promise<string | void>;
}

const CHECK_INTERVAL_MS = 30_000;
const MAX_ERROR_LENGTH = 500;

const jobs = new Map<string, Job>();
const running = new Set<string>();
/** Jobs to run once more when their current run ends. */
const requested = new Set<string>();
let timer: NodeJS.Timeout | undefined;

export function registerJob(job: Job) {
  if (jobs.has(job.name)) {
    throw new Error(`Job ${job.name} is registered twice`);
  }
  jobs.set(job.name, job);
}

/** Runs the job now, unless it is running already. */
export async function runJob(name: string) {
  const job = jobs.get(name);
  if (!job || running.has(name)) {
    return false;
  }
  running.add(name);
  const lastStartedAt = new Date();
  const save = (state: object, unset: object = {}) =>
    JobStateModel.updateOne(
      { name },
      { $set: state, $unset: unset },
      { upsert: true },
    );
  try {
    await save({ status: "running", lastStartedAt });
    logger.info(`[Job ${name}] started`);
    const lastResult = (await job.run()) ?? undefined;
    await save(
      { status: "idle", lastFinishedAt: new Date(), lastResult },
      { lastError: 1 },
    );
    logger.info(`[Job ${name}] finished: ${lastResult ?? "ok"}`);
  } catch (e) {
    logger.error(`[Job ${name}] failed`, e);
    await save({
      status: "failed",
      lastFinishedAt: new Date(),
      lastError: String(e?.message ?? e).slice(0, MAX_ERROR_LENGTH),
    }).catch(logger.error);
  } finally {
    running.delete(name);
    if (requested.delete(name)) {
      requestJob(name);
    }
  }
  return true;
}

/**
 * Runs the job soon, because its input changed. A run that is in progress may
 * have read the old input, so the job then runs once more after it.
 */
export function requestJob(name: string) {
  if (running.has(name)) {
    requested.add(name);
    return;
  }
  runJob(name).catch(logger.error);
}

/** When the job works, for pages that wait for its result. */
export async function getJobTiming(name: string) {
  const state = await JobStateModel.findOne({ name }).lean();
  const startedAt = state?.lastStartedAt;
  return {
    running: running.has(name),
    startedAt,
    nextRunAt: new Date(
      Math.max(
        Date.now(),
        (startedAt?.getTime() ?? 0) + (jobs.get(name)?.everyMs ?? 0),
      ),
    ),
  };
}

export async function getJobs() {
  const states = await JobStateModel.find().lean();
  const stateByName = new Map(states.map((state) => [state.name, state]));
  return [...jobs.values()].map(({ name, description, everyMs }) => {
    const state = stateByName.get(name);
    return {
      name,
      description,
      everyMs,
      status: running.has(name)
        ? "running"
        : state?.status === "failed"
          ? "failed"
          : "idle",
      lastStartedAt: state?.lastStartedAt,
      lastFinishedAt: state?.lastFinishedAt,
      lastResult: state?.lastResult,
      lastError: state?.lastError,
    };
  });
}

/**
 * Starts each registered job when its interval since the last start is over.
 * The last start is stored, so a restart does not run all jobs again.
 */
export function startScheduler() {
  const check = async () => {
    const states = await JobStateModel.find().lean();
    const startByName = new Map(
      states.map((state) => [state.name, state.lastStartedAt?.getTime() ?? 0]),
    );
    for (const job of jobs.values()) {
      if (Date.now() - (startByName.get(job.name) ?? 0) >= job.everyMs) {
        runJob(job.name).catch(logger.error);
      }
    }
  };
  check().catch(logger.error);
  timer = setInterval(() => check().catch(logger.error), CHECK_INTERVAL_MS);
}

export function stopScheduler() {
  clearInterval(timer);
}

/** For tests. */
export function resetJobs() {
  stopScheduler();
  requested.clear();
  jobs.clear();
}
