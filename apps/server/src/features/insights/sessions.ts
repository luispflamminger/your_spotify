import { Play } from "./history";
import { MINUTE_MS } from "./time";

const MAX_PAUSE_MS = 30 * MINUTE_MS;
/** A song that repeats this often, without real times, is a forgotten loop. */
const MAX_REPEATS = 20;

export interface Session {
  plays: Play[];
  /** Listening time, without the pauses. */
  ms: number;
}

/** Plays with pauses of at most 30 minutes between them. */
export function findSessions(plays: Play[]): Session[] {
  const sessions: Session[] = [];
  let repeats = 0;
  let previous: Play | undefined;
  for (const play of plays) {
    repeats = previous?.song === play.song ? repeats + 1 : 1;
    // `at` is the end of a play, and the pause ends when the next one starts.
    const pause = previous ? play.at - play.ms - previous.at : Infinity;
    const session = sessions.at(-1);
    if (
      session &&
      pause <= MAX_PAUSE_MS &&
      (play.exact || repeats <= MAX_REPEATS)
    ) {
      session.plays.push(play);
      session.ms += play.ms;
    } else {
      sessions.push({ plays: [play], ms: play.ms });
    }
    previous = play;
  }
  return sessions;
}
