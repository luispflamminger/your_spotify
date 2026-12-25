/** How far a job of the server is with work that a page waits for. */
export interface Progress {
  done: number;
  total: number;
  running: boolean;
  /** A rough guess. Unset at the end. */
  secondsLeft?: number;
  /** When the job goes on, if it does not run now. */
  nextRunAt?: string;
}
