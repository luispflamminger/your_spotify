import { registerJob } from "../../jobs/scheduler";
import { enrichArtists } from "./enrichment";
import { updateGenres } from "./update";

const HOUR_MS = 60 * 60 * 1000;
const MAX_RUN_MS = 45 * 60 * 1000;

export function registerGenresJobs() {
  registerJob({
    name: "genres.collect",
    description: "Collects genres and similar artists from open databases",
    everyMs: HOUR_MS,
    run: async () => {
      const { checked, left } = await enrichArtists({ maxMs: MAX_RUN_MS });
      const { artists, withGenres } = await updateGenres();
      return `${checked} artists checked, ${left} left, ${withGenres} of ${artists} have genres`;
    },
  });
}
