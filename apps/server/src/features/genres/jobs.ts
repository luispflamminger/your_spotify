import { registerJob } from "../../jobs/scheduler";
import { enrichArtists } from "./enrichment";
import { updateGenres } from "./update";

export const GENRES_JOB = "genres.collect";

const HOUR_MS = 60 * 60 * 1000;
const MAX_RUN_MS = 45 * 60 * 1000;

const handlers = new Set<() => void>();

/** Calls `handler` each time after new artists got their genres. */
export const onGenresUpdated = (handler: () => void) => {
  handlers.add(handler);
};

async function updateAndTell() {
  const result = await updateGenres();
  handlers.forEach((handler) => handler());
  return result;
}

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
        await updateAndTell();
      }
    },
  });
  const update = result.checked > 0 ? updateAndTell : updateGenres;
  return { ...result, ...(await update()) };
}

export function registerGenresJobs() {
  registerJob({
    name: GENRES_JOB,
    description: "Collects genres and similar artists from open databases",
    everyMs: HOUR_MS,
    run: async () => {
      const result = await collectGenres({ maxMs: MAX_RUN_MS });
      return [
        `${result.checked} artists checked`,
        `${result.left} left`,
        `${result.leftForDeezer} to look up in Deezer`,
        ...(result.leftForListenBrainz > 0
          ? [`${result.leftForListenBrainz} waiting for ListenBrainz`]
          : []),
        `${result.withGenres} of ${result.artists} have genres`,
      ].join(", ");
    },
  });
}
