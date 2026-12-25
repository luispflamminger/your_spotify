import { registerJob } from "../../jobs/scheduler";
import { enrichArtists } from "./enrichment";
import { updateGenres } from "./update";

const HOUR_MS = 60 * 60 * 1000;
const MAX_RUN_MS = 45 * 60 * 1000;

/**
 * Collects data and computes the genres from it, first after one batch, then
 * after each time twice as many: the most played artists are at the start,
 * so the first results already cover most of the plays.
 */
export async function collectGenres(
  options: Omit<Parameters<typeof enrichArtists>[0], "onBatch">,
) {
  let batches = 0;
  let next = 1;
  const result = await enrichArtists({
    ...options,
    onBatch: async () => {
      batches += 1;
      if (batches === next) {
        next *= 2;
        await updateGenres();
      }
    },
  });
  return { ...result, ...(await updateGenres()) };
}

export function registerGenresJobs() {
  registerJob({
    name: "genres.collect",
    description: "Collects genres and similar artists from open databases",
    everyMs: HOUR_MS,
    run: async () => {
      const { checked, left, leftForDeezer, artists, withGenres } =
        await collectGenres({ maxMs: MAX_RUN_MS });
      return `${checked} artists checked, ${left} left, ${leftForDeezer} to look up in Deezer, ${withGenres} of ${artists} have genres`;
    },
  });
}
