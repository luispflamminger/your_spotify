import {
  getArtistIdsWithoutPicture,
  setMissingArtistPicture,
} from "../database";
import { getArtistFromOEmbed } from "../tools/apis/spotifyOEmbed";
import { logger } from "../tools/logger";
import { wait } from "../tools/misc";

const INTERVAL_MS = 24 * 60 * 60 * 1000;
// Then oEmbed is probably down, and the next round tries again.
const MAX_CONSECUTIVE_FAILURES = 5;

async function addMissingArtistPictures() {
  const ids = await getArtistIdsWithoutPicture();
  let added = 0;
  let consecutiveFailures = 0;
  for (const id of ids) {
    try {
      const artist = await getArtistFromOEmbed(id);
      consecutiveFailures = 0;
      if (artist && artist.images.length > 0) {
        await setMissingArtistPicture(id, artist.images);
        added += 1;
      }
    } catch (e) {
      logger.warn(`Could not get the picture of artist ${id}`, e);
      consecutiveFailures += 1;
      if (consecutiveFailures >= MAX_CONSECUTIVE_FAILURES) {
        logger.warn("Too many failures, trying artist pictures again later");
        break;
      }
    }
  }
  logger.info(
    `Added pictures to ${added} of ${ids.length} artists without a picture`,
  );
}

/**
 * Looks once a day for pictures of the artists that have none. An artist is
 * stored without a picture when the oEmbed request fails, but also when
 * Spotify has no picture of the artist, which can change later.
 */
export const artistPicturesLoop = async () => {
  while (true) {
    try {
      await addMissingArtistPictures();
    } catch (e) {
      logger.error("Could not add missing artist pictures", e);
    }
    await wait(INTERVAL_MS);
  }
};
