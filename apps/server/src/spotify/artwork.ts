import { AlbumModel, ArtistModel } from "../database/Models";
import {
  getArtistFromOEmbed,
  getTrackCoverFromOEmbed,
} from "../tools/apis/spotifyOEmbed";
import { logger } from "../tools/logger";

// Then oEmbed is probably down.
const MAX_CONSECUTIVE_FAILURES = 5;

const WITHOUT_IMAGE = { "images.0": { $exists: false } };

export interface ArtworkResult {
  added: number;
  /** False if too many requests failed. */
  complete: boolean;
}

/**
 * Runs `add` for one item after the other. One failed item does not stop the
 * others, but a source that is down does.
 */
async function addImages<T>(
  items: T[],
  add: (item: T) => Promise<boolean>,
): Promise<ArtworkResult> {
  let added = 0;
  let consecutiveFailures = 0;
  for (const item of items) {
    try {
      if (await add(item)) {
        added += 1;
      }
      consecutiveFailures = 0;
    } catch (e) {
      logger.warn("Could not get an image from oEmbed", e);
      consecutiveFailures += 1;
      if (consecutiveFailures >= MAX_CONSECUTIVE_FAILURES) {
        logger.warn("Too many failures, trying images again later");
        return { added, complete: false };
      }
    }
  }
  return { added, complete: true };
}

/** Looks for the pictures of artists, by their real IDs. */
export const addArtistPictures = (ids: string[]) =>
  addImages(ids, async (id) => {
    const images = (await getArtistFromOEmbed(id))?.images ?? [];
    // An artist without a picture can get one later.
    await ArtistModel.updateOne(
      { id, ...WITHOUT_IMAGE },
      { $set: { imagesCheckedAt: new Date(), images } },
    );
    return images.length > 0;
  });

/**
 * Looks for the covers of albums. The ID of any track of an album is enough,
 * so this also works for albums that are known only by name.
 */
export const addAlbumCovers = (albums: { id: string; trackId: string }[]) =>
  addImages(albums, async ({ id, trackId }) => {
    const images = (await getTrackCoverFromOEmbed(trackId)) ?? [];
    await AlbumModel.updateOne(
      { id, ...WITHOUT_IMAGE },
      { $set: { imagesCheckedAt: new Date(), images } },
    );
    return images.length > 0;
  });
