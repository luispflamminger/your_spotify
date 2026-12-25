import { storeInUser } from "../src/database";
import { InfosModel, TrackModel } from "../src/database/Models";
import { credentials } from "../src/tools/oauth/credentials";
import { createTestUser } from "./helpers";
import { spotify } from "./setup";

/** Creates the user of the fake Spotify library, with all permissions. */
export async function createLibraryUser(name = "tester") {
  const { user, userId } = await createTestUser(name);
  await storeInUser("_id", user._id, {
    scopes: credentials.spotify.scopes.split(" "),
  });
  spotify.me = { id: `spotify-${name}`, display_name: name };
  return { user, userId };
}

export const daysAgo = (days: number) =>
  new Date(Date.now() - days * 24 * 60 * 60 * 1000);

/** Stores plays of a track that the library sync has stored already. */
export async function play(userId: string, trackId: string, dates: Date[]) {
  const track = await TrackModel.findOne({ id: trackId }).lean();
  if (!track) {
    throw new Error(`Track ${trackId} is not stored`);
  }
  await InfosModel.insertMany(
    dates.map((played_at) => ({
      owner: userId,
      id: trackId,
      albumId: track.album,
      primaryArtistId: track.artists[0],
      artistIds: track.artists,
      durationMs: track.duration_ms,
      played_at,
    })),
  );
}
