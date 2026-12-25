import { registerConnectionJobs } from "../features/connection";
import { registerDuplicatesJobs } from "../features/duplicates";
import { registerGenresJobs } from "../features/genres";
import { registerInsightsJobs } from "../features/insights";
import { registerLibraryJobs } from "../features/library/jobs";
import { registerMetadataJobs } from "../features/metadata";
import { registerPlaylistsJobs } from "../features/playlists";
import { registerRadarJobs } from "../features/radar";

/**
 * Registers the scheduled jobs of all features. Each feature exports its own
 * `register<Feature>Jobs` function; add one line here per feature.
 */
export function registerAllJobs() {
  registerConnectionJobs();
  registerDuplicatesJobs();
  registerGenresJobs();
  registerInsightsJobs();
  registerMetadataJobs();
  registerLibraryJobs();
  registerPlaylistsJobs();
  registerRadarJobs();
}
