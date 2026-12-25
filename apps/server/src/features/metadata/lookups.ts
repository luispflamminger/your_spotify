import { TrackModel } from "../../database/Models";
import { SpotifyTrack } from "../../database/schemas/track";
import {
  isCatalogTrack,
  upsertCatalogFromSpotifyTracks,
} from "../../spotify/catalog";
import { HttpError } from "../../tools/apis/queueHttpClient";
import { SpotifyAPI } from "../../tools/apis/spotifyApi";
import { isTrackUseIncomplete } from "../../tools/importers/running";
import { longWriteDbLock } from "../../tools/lock";
import { logger } from "../../tools/logger";
import { getConnectedUsers } from "../../tools/oauth/connection";
import { pickTracksToLookUp } from "./priorities";

// Spotify allows about 440 items per day for the whole account. The rest is
// for tracks that the server needs at once, see Database.fixMissingTrackData.
export const DAILY_LOOKUPS = 400;
const TRACKS_PER_REQUEST = 50;
const DAY_MS = 24 * 60 * 60 * 1000;

export const countRecentLookups = () =>
  TrackModel.countDocuments({
    lookedUpAt: { $gt: new Date(Date.now() - DAY_MS) },
  });

/**
 * Gets the real data of the most useful provisional tracks from Spotify,
 * until the quota or our share of it is used up. Does nothing while an import
 * runs, because its plays decide what is useful. Returns the number of tracks
 * that are complete now.
 */
export async function lookUpProvisionalTracks() {
  // The quota belongs to the app, so the sign-in of any user works.
  const [user] = await getConnectedUsers();
  if (!user) {
    return 0;
  }
  const spotifyApi = new SpotifyAPI(user._id.toString());
  let budget = DAILY_LOOKUPS - (await countRecentLookups());
  let completed = 0;
  while (budget > 0) {
    // Pick again after each request: its merges change what is most useful.
    // An import stores its tracks under the lock, after it is registered.
    const ids = await longWriteDbLock.run(async () =>
      isTrackUseIncomplete()
        ? []
        : pickTracksToLookUp(Math.min(budget, TRACKS_PER_REQUEST)),
    );
    if (ids.length === 0) {
      break;
    }
    let tracks: (SpotifyTrack | undefined)[];
    try {
      tracks = await spotifyApi.getTracks(ids, { waitForQuota: false });
    } catch (e) {
      if (e instanceof HttpError && e.status === 429) {
        logger.info("The Spotify quota is used up, continuing later");
        break;
      }
      throw e;
    }
    // Spotify can answer with the same recording under another ID.
    const found = tracks.flatMap((track, i) =>
      track && isCatalogTrack(track)
        ? [{ ...track, id: ids[i]!, uri: `spotify:track:${ids[i]}` }]
        : [],
    );
    await upsertCatalogFromSpotifyTracks(found);
    // Also marks the tracks that Spotify does not know, so that they are not
    // asked for again.
    await TrackModel.updateMany(
      { id: { $in: ids } },
      { $set: { lookedUpAt: new Date() } },
    );
    completed += found.length;
    budget -= ids.length;
  }
  return completed;
}
