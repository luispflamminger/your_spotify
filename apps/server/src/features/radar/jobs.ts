import { UserModel } from "../../database/Models";
import { registerJob, runJob } from "../../jobs/scheduler";
import { logger } from "../../tools/logger";
import { updateArtists } from "./artists";
import { readConcertSources, removeOldEvents } from "./concertSync";
import { identifyArtists } from "./identities";
import { notifyUser } from "./notifications";
import { checkReleases, linkToSpotify, removeOldReleases } from "./releaseSync";
import { concertSources } from "./sources";

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;

/** Runs `work` for each user. The error of one does not stop the others. */
async function forEachUser(work: (userId: string) => Promise<unknown>) {
  const users = await UserModel.find({}, { _id: 1, username: 1 }).lean();
  for (const { _id, username } of users) {
    try {
      await work(_id.toString());
    } catch (e) {
      logger.error(`Radar: failed for ${username}`, e);
    }
  }
}

export function registerRadarJobs() {
  registerJob({
    name: "radar.artists",
    description: "Works out which artists the radar watches",
    everyMs: 24 * HOUR_MS,
    run: async () => {
      let watched = 0;
      await forEachUser(async (userId) => {
        watched += await updateArtists(userId);
      });
      return `${watched} artists watched`;
    },
  });
  registerJob({
    name: "radar.concerts",
    // The job runs each hour, but asks each source only once a day.
    description: "Looks for concerts and sends reminders",
    everyMs: HOUR_MS,
    run: async () => {
      const results = await readConcertSources(concertSources);
      await removeOldEvents();
      await forEachUser(notifyUser);
      return results.length === 0
        ? "no source was due"
        : results
            .map(({ source, ...result }) =>
              "error" in result
                ? `${source}: failed`
                : `${source}: ${result.events} events`,
            )
            .join(", ");
    },
  });
  registerJob({
    name: "radar.releases",
    description: "Looks for new releases of your artists",
    everyMs: 15 * MINUTE_MS,
    run: async () => {
      const unknown = await identifyArtists({ maxMs: 5 * MINUTE_MS });
      const { checked, added, left } = await checkReleases({
        maxMs: 7 * MINUTE_MS,
      });
      await linkToSpotify();
      await removeOldReleases();
      return `${checked} artists checked, ${added} new releases, ${left + unknown} artists left`;
    },
  });
}

/** After a change of the settings, so that new places get their concerts. */
export const refreshConcerts = () => runJob("radar.concerts");
