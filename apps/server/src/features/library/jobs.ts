import { UserModel } from "../../database/Models";
import { registerJob } from "../../jobs/scheduler";
import { logger } from "../../tools/logger";
import { runAutomaticRules } from "./care";
import { getMissingScopes } from "./status";
import { syncLibrary } from "./sync";
import { plural } from "./text";

const SYNC_INTERVAL_MS = 15 * 60 * 1000;

/** Updates the copy of the library, then applies the automatic rules. */
export async function refreshLibrary(
  userId: string,
  options?: { complete?: boolean },
) {
  const result = await syncLibrary(userId, options);
  const changes = await runAutomaticRules(userId);
  return { ...result, changes };
}

async function refreshAllLibraries() {
  const users = await UserModel.find(
    { refreshToken: { $nin: [null, ""] } },
    { _id: 1, username: 1 },
  ).lean();
  const results: string[] = [];
  for (const { _id, username } of users) {
    const userId = _id.toString();
    if ((await getMissingScopes(userId)).length > 0) {
      results.push(`${username}: needs a new sign-in`);
      continue;
    }
    try {
      const { added, removed, failed, changes } = await refreshLibrary(userId);
      const sum = (counts: Record<string, number>) =>
        Object.values(counts).reduce((total, count) => total + count, 0);
      results.push(
        [
          `${username}: ${sum(added)} new`,
          `${sum(removed)} removed`,
          ...(changes > 0 ? [plural(changes, "automatic change")] : []),
          ...(failed.length > 0 ? [`could not read ${failed.join(", ")}`] : []),
        ].join(", "),
      );
    } catch (e) {
      logger.error(`Could not refresh the library of ${username}`, e);
      results.push(`${username}: failed`);
    }
  }
  return results.join("; ");
}

export function registerLibraryJobs() {
  registerJob({
    name: "library-sync",
    description: "Reads the Spotify library and applies the library rules",
    everyMs: SYNC_INTERVAL_MS,
    run: refreshAllLibraries,
  });
}
