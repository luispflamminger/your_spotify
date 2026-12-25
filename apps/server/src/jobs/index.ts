import { registerGenresJobs } from "../features/genres";
import { registerLibraryJobs } from "../features/library/jobs";
import { registerMetadataJobs } from "../features/metadata";

/**
 * Registers the scheduled jobs of all features. Each feature exports its own
 * `register<Feature>Jobs` function; add one line here per feature.
 */
export function registerAllJobs() {
  registerGenresJobs();
  registerLibraryJobs();
  registerMetadataJobs();
}
