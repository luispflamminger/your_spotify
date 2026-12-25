import { registerLibraryJobs } from "../features/library/jobs";
import { registerMetadataJobs } from "../features/metadata";
import { registerGenresJobs } from "../features/genres";

/**
 * Registers the scheduled jobs of all features. Each feature exports its own
 * `register<Feature>Jobs` function; add one line here per feature.
 */
export function registerAllJobs() {
  registerLibraryJobs();
  registerMetadataJobs();
  registerGenresJobs();
}
