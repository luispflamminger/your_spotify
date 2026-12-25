import { TrackModel, UserModel } from "../../database/Models";
import { SpotifyTrack } from "../../database/schemas/track";
import {
  isCatalogTrack,
  upsertCatalogFromSpotifyTracks,
} from "../../spotify/catalog";
import { HttpError } from "../../tools/apis/queueHttpClient";
import { SpotifyAPI } from "../../tools/apis/spotifyApi";
import { logger } from "../../tools/logger";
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

/** The quota belongs to the app, so the sign-in of any user works. */
async function getSpotifyUserId() {
  const user = await UserModel.findOne(
    { refreshToken: { $nin: [null, ""] } },
    { _id: 1 },
  )
    .sort({ admin: -1, _id: 1 })
    .lean();
  return user?._id.toString();
}

/**
 * Gets the real data of the most useful provisional tracks from Spotify,
 * until the quota or our share of it is used up. Returns the number of tracks
 * that are complete now.
 */
export async function lookUpProvisionalTracks() {
  const userId = await getSpotifyUserId();
  if (!userId) {
    return 0;
  }
  const spotifyApi = new SpotifyAPI(userId);
  let budget = DAILY_LOOKUPS - (await countRecentLookups());
  let completed = 0;
  while (budget > 0) {
    // Pick again after each request: its merges change what is most useful.
    const ids = await pickTracksToLookUp(Math.min(budget, TRACKS_PER_REQUEST));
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
