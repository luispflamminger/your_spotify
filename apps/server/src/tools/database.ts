import {
  getAllUsers,
  getPossibleDuplicates,
  deleteInfos,
  getUserInfoCount,
} from "../database";
import {
  getCompatibilityVersion,
  getMongoInfos,
  setFeatureCompatibilityVersion,
} from "../database/queries/meta";
import {
  getAdminUser,
  getTracksWithoutAlbum,
  getAlbumsWithoutArtist,
  getInfosWithoutTracks,
} from "../database/queries/tools";
import {
  getAlbums,
  getArtists,
  getTracks,
  storeTrackAlbumArtist,
} from "../spotify/dbTools";
import { isLocalId } from "../spotify/localIds";
import { getWithDefault } from "./env";
import { longWriteDbLock } from "./lock";
import { logger } from "./logger";
import { uniq } from "./misc";
import { compact } from "./utils";

export class Database {
  static async detectUpgrade() {
    if (getWithDefault("MONGO_NO_ADMIN_RIGHTS", false)) {
      return;
    }
    const infos = await getMongoInfos();
    const [major, minor] = infos.versionArray;
    const [compatibilityMajor, compatibilityMinor] = (
      await getCompatibilityVersion()
    ).featureCompatibilityVersion.version.split(".");
    if (
      compatibilityMajor === undefined ||
      compatibilityMinor === undefined ||
      major === undefined ||
      minor === undefined
    ) {
      logger.warn("Could not get mongo version");
      return;
    }
    if (+compatibilityMajor > major) {
      throw new Error("Cannot downgrade the database");
    }
    if (major === +compatibilityMajor && minor === +compatibilityMinor) {
      return;
    }
    logger.info(`Setting feature compatibility version to ${major}.${minor}`);
    await setFeatureCompatibilityVersion(`${major}.${minor ?? 0}`, major);
  }

  static async fixMissingTrackData() {
    await longWriteDbLock.lock();
    logger.info("Checking database for missing track data...");
    const user = await getAdminUser();
    if (!user) {
      logger.warn("No user is admin, cannot auto fix database");
      longWriteDbLock.unlock();
      return;
    }
    const allInfos = await getInfosWithoutTracks();
    if (allInfos.length > 0) {
      const trackIds = uniq(allInfos.map((e) => e.id));
      logger.info(`Fixing missing tracks (${trackIds.join(",")})`);
      try {
        // Do not wait for the Spotify quota here: this runs before the
        // server starts. The next start tries again.
        const tracks = await getTracks(user._id.toString(), trackIds, {
          retry429MaxAttempts: 0,
          waitForQuota: false,
        });
        await storeTrackAlbumArtist({ tracks });
      } catch (e) {
        logger.error("Could not fix missing tracks, retrying at next start", e);
      }
    }
    // Spotify does not know local IDs. The metadata job replaces them.
    const allTracks = (await getTracksWithoutAlbum()).filter(
      (track) => !isLocalId(track.album),
    );
    if (allTracks.length > 0) {
      const albumIds = uniq(allTracks.map((t) => t.album));
      logger.info(
        `Fixing missing albums for tracks ${allTracks.map((track) => track.id).join(",")} (${albumIds.join(",")})`,
      );
      try {
        const albums = await getAlbums(user._id.toString(), albumIds, {
          retry429MaxAttempts: 0,
          waitForQuota: false,
        });
        await storeTrackAlbumArtist({ albums });
      } catch (e) {
        logger.error("Could not fix missing albums, retrying at next start", e);
      }
    }
    const allAlbums = (await getAlbumsWithoutArtist()).filter(
      (album) => !isLocalId(album.artists[album.index] ?? ""),
    );
    if (allAlbums.length > 0) {
      const artistIds = uniq(compact(allAlbums.map((t) => t.artists[t.index])));
      logger.info(
        `Fixing missing artists for albums ${allAlbums.map((track) => track.id).join(",")} (${artistIds.join(",")})`,
      );
      try {
        const artists = await getArtists(user._id.toString(), artistIds, {
          retry429MaxAttempts: 0,
          waitForQuota: false,
        });
        await storeTrackAlbumArtist({ artists });
      } catch (e) {
        logger.error(
          "Could not fix missing artists, retrying at next start",
          e,
        );
      }
    }
    if (allInfos.length > 0 || allTracks.length > 0 || allAlbums.length > 0) {
      const total = allInfos.length + allTracks.length + allAlbums.length;
      logger.info(`Database fixed ${total} missing entries`);
    }
    longWriteDbLock.unlock();
  }

  static async deletePossibleDuplicates() {
    const users = await getAllUsers(false);
    const allToDelete = new Set<string>();

    const duplicateBatch = 50_000;

    for (const user of users) {
      const infoCountForUser = await getUserInfoCount(user._id.toString());
      for (let i = 0; i < infoCountForUser; i += duplicateBatch) {
        const duplicates = await getPossibleDuplicates(
          user._id.toString(),
          30,
          duplicateBatch,
          i,
        );
        const nbDuplicates = duplicates.reduce((acc, curr) => {
          curr.duplicates.forEach((duplicate: any) => {
            allToDelete.add(duplicate[1]._id.toString());
          });
          return acc + curr.duplicates.length;
        }, 0);
        if (nbDuplicates > 0) {
          logger.info(
            `Removing ${nbDuplicates} duplicates for user ${user.username}`,
          );
        }
      }
    }
    await deleteInfos([...allToDelete.values()]);
  }

  static async startup() {
    await Database.detectUpgrade();
    await Database.fixMissingTrackData();
    await Database.deletePossibleDuplicates();
  }
}
