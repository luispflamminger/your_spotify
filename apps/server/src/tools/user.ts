import {
  deleteAllInfosFromUserId,
  deleteAllLibraryData,
  deleteAllOrphanTracks,
  deleteUser as dbDeleteUser,
} from "../database";
import { deleteInsights } from "../features/insights";
import { longWriteDbLock } from "./lock";
import { logger } from "./logger";

export const deleteUser = async (userId: string) => {
  logger.info(`Deleting user ${userId}`);
  await longWriteDbLock.run(async () => {
    await deleteAllInfosFromUserId(userId);
    await deleteAllLibraryData(userId);
    await deleteInsights(userId);
    await dbDeleteUser(userId);
    await deleteAllOrphanTracks();
  });
};
