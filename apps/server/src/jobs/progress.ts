import { getJobTiming } from "./scheduler";

/** How far a job is with work that a page waits for. */
export interface Progress {
  done: number;
  total: number;
  running: boolean;
  /** A rough guess from the speed of the current run. Unset at the end. */
  secondsLeft?: number;
  /** When the job goes on, if it does not run now. */
  nextRunAt?: Date;
}

/** With fewer results, the speed of a run says nothing. */
const MIN_MEASURED = 10;

export async function describeProgress({
  job,
  done,
  total,
  ahead,
  secondsEach,
  countSince,
}: {
  job: string;
  done: number;
  total: number;
  /** How much the job does until this part is done, also for other users. */
  ahead: number;
  /** The usual time for one, until the run is long enough to measure it. */
  secondsEach: number;
  /** How much the job did since then. */
  countSince: (start: Date) => Promise<number>;
}): Promise<Progress> {
  const { running, startedAt, nextRunAt } = await getJobTiming(job);
  if (done >= total) {
    return { done, total, running };
  }
  const measured = running && startedAt ? await countSince(startedAt) : 0;
  const speed =
    measured >= MIN_MEASURED
      ? (Date.now() - startedAt!.getTime()) / 1000 / measured
      : secondsEach;
  return {
    done,
    total,
    running,
    secondsLeft: Math.round(ahead * speed),
    ...(running ? {} : { nextRunAt }),
  };
}
