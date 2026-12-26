import { Types } from "mongoose";

import { SortingSuggestionModel } from "../../database/Models";
import { SpotifyAPI } from "../../tools/apis/spotifyApi";
import { addActivity, updateActivity } from "../activity";
import { getTrackInfos } from "../library/queries";
import { plural } from "../library/text";
import { clusterByGenre } from "./clusters";
import { getContext } from "./context";
import { addTracks, REQUEST_CONFIG, settle } from "./spotifyPlaylists";

const MIN_SONGS = 8;
const MAX_PROPOSALS = 12;

const openWithoutTarget = (userId: string) => ({
  owner: new Types.ObjectId(userId),
  status: "open" as const,
  "targets.0": { $exists: false },
});

/** New playlists for the liked songs that fit into none of the user's. */
export async function getProposals(userId: string) {
  const [context, trackIds] = await Promise.all([
    getContext(userId),
    SortingSuggestionModel.distinct("trackId", openWithoutTarget(userId)),
  ]);
  const songs = trackIds
    .map((id) => context.songs.get(id))
    .filter((song) => song !== undefined);
  const clusters = clusterByGenre(context, songs, {
    minSongs: MIN_SONGS,
    maxClusters: MAX_PROPOSALS,
  });
  const infos = await getTrackInfos(trackIds);
  return clusters.map(({ name, songs: own }) => ({
    name,
    tracks: own.flatMap((song) => infos.get(song.id) ?? []),
  }));
}

/**
 * Creates a normal playlist from liked songs. From now on it is one of the
 * user's playlists: the app learns it and does not refresh it.
 */
export async function createFromProposal(
  userId: string,
  { name, trackIds }: { name: string; trackIds: string[] },
) {
  const api = new SpotifyAPI(userId);
  const { id } = await api.createPlaylist(
    name,
    [],
    { public: false },
    REQUEST_CONFIG,
  );
  // Recorded before the songs are added, so that the user can find and undo
  // the playlist whatever fails now.
  const activityId = await addActivity(userId, {
    kind: "playlists.created",
    title: `Created “${name}”`,
    link: "/playlists/inbox",
    undo: { type: "created", playlistId: id, trackIds },
  });
  const change = await settle(addTracks(userId, id, trackIds), trackIds);
  await SortingSuggestionModel.updateMany(
    { ...openWithoutTarget(userId), trackId: { $in: change.changed } },
    { $set: { status: "done", decidedAt: new Date() } },
  );
  await updateActivity(activityId!, {
    title: `Created “${name}” with ${plural(change.changed.length, "song")}`,
  });
  return {
    spotifyId: id,
    added: change.changed.length,
    failed: change.failed.length,
    error: change.error,
  };
}
