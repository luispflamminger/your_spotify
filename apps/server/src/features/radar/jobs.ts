import { UserModel } from "../../database/Models";
import { registerJob, requestJob, runJob } from "../../jobs/scheduler";
import { logger } from "../../tools/logger";
import { updateArtists } from "./artists";
import { removeOldEvents, syncConcerts } from "./concertSync";
import { identifyArtists } from "./identities";
import { isJamBaseEnabled } from "./jambase";
import { notifyUser } from "./notifications";
import { checkReleases, linkToSpotify, removeOldReleases } from "./releaseSync";

export const ARTISTS_JOB = "radar.artists";
export const RELEASES_JOB = "radar.releases";

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const MAX_RELEASES_RUN_MS = 12 * MINUTE_MS;
const ARTISTS_PER_ROUND = 20;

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

/**
 * Finds artists at Deezer and reads their releases, a few at a time. So the
 * releases of the favourites are there after a minute, and not when all
 * artists are found.
 */
async function collectReleases() {
  const end = Date.now() + MAX_RELEASES_RUN_MS;
  const total = { checked: 0, added: 0 };
  for (;;) {
    const { identified, left: unknown } = await identifyArtists({
      maxMs: end - Date.now(),
      maxArtists: ARTISTS_PER_ROUND,
    });
    const { checked, added, left } = await checkReleases({
      maxMs: end - Date.now(),
    });
    total.checked += checked;
    total.added += added;
    if (unknown === 0 || identified === 0 || Date.now() >= end) {
      return { ...total, left: unknown + left };
    }
  }
}

export function registerRadarJobs() {
  registerJob({
    name: ARTISTS_JOB,
    description: "Works out which artists the radar watches",
    everyMs: 24 * HOUR_MS,
    run: async () => {
      let watched = 0;
      await forEachUser(async (userId) => {
        watched += await updateArtists(userId);
      });
      // New artists do not have to wait for the next interval.
      requestJob(RELEASES_JOB);
      return `${watched} artists watched`;
    },
  });
  registerJob({
    name: "radar.concerts",
    // The job runs each hour, but asks JamBase only once a day.
    description: "Looks for concerts and sends reminders",
    everyMs: HOUR_MS,
    run: async () => {
      const results = isJamBaseEnabled() ? await syncConcerts() : [];
      await removeOldEvents();
      await forEachUser(notifyUser);
      return results.length === 0
        ? "no search was due"
        : results
            .map(({ key, events, error }) =>
              error ? `${key}: failed` : `${key}: ${events} events`,
            )
            .join(", ");
    },
  });
  registerJob({
    name: RELEASES_JOB,
    description: "Looks for new releases of your artists",
    everyMs: 15 * MINUTE_MS,
    run: async () => {
      const { checked, added, left } = await collectReleases();
      await linkToSpotify();
      await removeOldReleases();
      return `${checked} artists checked, ${added} new releases, ${left} artists left`;
    },
  });
}

/** After a change of the settings, so that new places get their concerts. */
export const refreshConcerts = () => runJob("radar.concerts");
