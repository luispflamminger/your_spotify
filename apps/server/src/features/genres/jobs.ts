import { registerJob } from "../../jobs/scheduler";
import { collectGenres } from "./enrichment";

export const GENRES_JOB = "genres.collect";

const HOUR_MS = 60 * 60 * 1000;
const MAX_RUN_MS = 45 * 60 * 1000;

export function registerGenresJobs() {
  registerJob({
    name: GENRES_JOB,
    description: "Collects genres and similar artists from open databases",
    everyMs: HOUR_MS,
    run: async () => {
      const { checked, left, artists, withGenres } = await collectGenres({
        maxMs: MAX_RUN_MS,
      });
      return `${checked} artists checked, ${left} left, ${withGenres} of ${artists} have genres`;
    },
  });
}
