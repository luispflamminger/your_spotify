import { registerJob } from "../../jobs/scheduler";
import { logger } from "../../tools/logger";
import { getConnectedUsers } from "../../tools/oauth/connection";
import { onGenresUpdated } from "../genres";
import { onNewLikedTracks } from "../library";
import { getLibraryStatus } from "../library/status";
import { sortNewLikes, updateSorting } from "./autosort";
import { forgetAllContexts } from "./context";
import { refreshDuePlaylists } from "./smartPlaylists";
import "./undo";

const DAY_MS = 24 * 60 * 60 * 1000;

async function updateAllPlaylists() {
  const users = await getConnectedUsers();
  const results: string[] = [];
  for (const { _id, username } of users) {
    const userId = _id.toString();
    const { needsReconnect, ready } = await getLibraryStatus(userId);
    if (needsReconnect || !ready) {
      results.push(
        `${username}: ${needsReconnect ? "needs a new sign-in" : "waits for the library"}`,
      );
      continue;
    }
    try {
      const { playlists } = await updateSorting(userId);
      const { refreshed, failed } = await refreshDuePlaylists(userId);
      results.push(
        `${username}: learned ${playlists} playlists, updated ${refreshed} smart playlists${failed > 0 ? `, ${failed} failed` : ""}`,
      );
    } catch (e) {
      logger.error(`Could not update the playlists of ${username}`, e);
      results.push(`${username}: failed`);
    }
  }
  return results.join("; ");
}

export function registerPlaylistsJobs() {
  registerJob({
    name: "playlists-update",
    description: "Learns your playlists and refreshes the smart playlists",
    everyMs: DAY_MS,
    run: updateAllPlaylists,
  });
  onGenresUpdated(forgetAllContexts);
  onNewLikedTracks((userId, tracks) =>
    sortNewLikes(
      userId,
      tracks.map((track) => track.id),
    ),
  );
}
