import {
  deleteAllFeatureData,
  deleteAllInfosFromUserId,
  deleteAllLibraryData,
  deleteAllOrphanTracks,
  deleteAllRadarData,
  deleteUser as dbDeleteUser,
} from "../database";
import { deleteInsights } from "../features/insights";
import { forgetUser } from "../features/playlists/autosort";
import { runningImports } from "./importers/running";
import { longWriteDbLock } from "./lock";
import { logger } from "./logger";

export const deleteUser = async (userId: string) => {
  logger.info(`Deleting user ${userId}`);
  await longWriteDbLock.run(async () => {
    await deleteAllInfosFromUserId(userId);
    await deleteAllLibraryData(userId);
    await deleteInsights(userId);
    await deleteAllRadarData(userId);
    await deleteAllFeatureData(userId);
    await dbDeleteUser(userId);
    forgetUser(userId);
    // The tracks of a running import have no plays yet. The next deletion of
    // a user removes what stays behind now.
    if (runningImports.size === 0) {
      await deleteAllOrphanTracks();
    }
  });
};
