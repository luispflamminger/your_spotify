import { Types } from "mongoose";
import { z } from "zod";

import { SmartPlaylistModel } from "../../database/Models";
import { SpotifyAPI } from "../../tools/apis/spotifyApi";
import { registerUndoHandler } from "../activity";
import { reopenSuggestions } from "./autosort";
import { forgetContext } from "./context";
import { addTracks, removeTracks, REQUEST_CONFIG } from "./spotifyPlaylists";

const undoSchema = z.discriminatedUnion("type", [
  /** Songs of the inbox went into a playlist of the user. */
  z.object({
    type: z.literal("added"),
    playlistId: z.string(),
    trackIds: z.array(z.string()),
  }),
  z.object({
    type: z.literal("created"),
    playlistId: z.string(),
    smartPlaylistId: z.string().optional(),
    trackIds: z.array(z.string()).default([]),
  }),
  z.object({
    type: z.literal("refreshed"),
    playlistId: z.string(),
    smartPlaylistId: z.string(),
    added: z.array(z.string()),
    removed: z.array(z.string()),
  }),
]);

function failOnError({ error }: { error?: string }) {
  if (error) {
    throw new Error(error);
  }
}

async function undoChange(userId: string, data: Record<string, unknown>) {
  const undo = undoSchema.parse(data);
  const owner = new Types.ObjectId(userId);
  switch (undo.type) {
    case "added":
      failOnError(await removeTracks(userId, undo.playlistId, undo.trackIds));
      await reopenSuggestions(userId, undo.trackIds);
      break;
    case "created":
      // Spotify has no other way to delete a playlist, and keeps it for 90
      // days, so the user can still bring it back.
      await new SpotifyAPI(userId).removeFromLibrary(
        [`spotify:playlist:${undo.playlistId}`],
        REQUEST_CONFIG,
      );
      await SmartPlaylistModel.deleteOne({ owner, spotifyId: undo.playlistId });
      await reopenSuggestions(userId, undo.trackIds);
      break;
    default: {
      failOnError(await addTracks(userId, undo.playlistId, undo.removed));
      failOnError(await removeTracks(userId, undo.playlistId, undo.added));
      // The next refresh would do the same again.
      await SmartPlaylistModel.updateOne(
        { owner, _id: new Types.ObjectId(undo.smartPlaylistId) },
        {
          $set: { autoUpdate: false },
          $addToSet: { managed: { $each: undo.removed } },
        },
      );
      await SmartPlaylistModel.updateOne(
        { owner, _id: new Types.ObjectId(undo.smartPlaylistId) },
        { $pull: { managed: { $in: undo.added } } },
      );
    }
  }
  forgetContext(userId);
}

registerUndoHandler("playlists", undoChange);
