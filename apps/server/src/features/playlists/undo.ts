import { Types } from "mongoose";
import { z } from "zod";

import { SmartPlaylistModel } from "../../database/Models";
import { SpotifyAPI } from "../../tools/apis/spotifyApi";
import { registerUndoHandler } from "../activity";
import { reopenSuggestions } from "./autosort";
import { forgetContext } from "./context";
import { withPlaylistState } from "./smartPlaylists";
import {
  addTracks,
  hasOtherItems,
  PlaylistNotFoundError,
  removeTracks,
  REQUEST_CONFIG,
} from "./spotifyPlaylists";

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

/** Deletes the playlist, or only the songs of the app if there are others. */
async function undoCreation(
  userId: string,
  playlistId: string,
  trackIds: string[],
) {
  const playlist = await SmartPlaylistModel.findOne({
    owner: new Types.ObjectId(userId),
    spotifyId: playlistId,
  }).lean();
  const ofApp = [
    ...new Set([
      ...trackIds,
      ...(playlist?.managed ?? []),
      ...(playlist?.pending?.add ?? []),
    ]),
  ];
  try {
    if (await hasOtherItems(userId, playlistId, ofApp)) {
      failOnError(await removeTracks(userId, playlistId, ofApp));
      return;
    }
  } catch (e) {
    if (e instanceof PlaylistNotFoundError) {
      return;
    }
    throw e;
  }
  // Spotify has no other way to delete a playlist, and keeps it for 90 days,
  // so the user can still bring it back.
  await new SpotifyAPI(userId).removeFromLibrary(
    [`spotify:playlist:${playlistId}`],
    REQUEST_CONFIG,
  );
}

async function undoChange(userId: string, data: Record<string, unknown>) {
  const undo = undoSchema.parse(data);
  const { smartPlaylistId } = { smartPlaylistId: undefined, ...undo };
  // A refresh at the same time would store the state from before the undo.
  await (smartPlaylistId
    ? withPlaylistState(smartPlaylistId, () => reverse(userId, undo))
    : reverse(userId, undo));
  forgetContext(userId);
}

async function reverse(userId: string, undo: z.infer<typeof undoSchema>) {
  const owner = new Types.ObjectId(userId);
  switch (undo.type) {
    case "added":
      failOnError(await removeTracks(userId, undo.playlistId, undo.trackIds));
      await reopenSuggestions(userId, undo.trackIds);
      break;
    case "created":
      await undoCreation(userId, undo.playlistId, undo.trackIds);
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
          $unset: { pending: 1 },
          $addToSet: { managed: { $each: undo.removed } },
        },
      );
      await SmartPlaylistModel.updateOne(
        { owner, _id: new Types.ObjectId(undo.smartPlaylistId) },
        { $pull: { managed: { $in: undo.added } } },
      );
    }
  }
}

registerUndoHandler("playlists", undoChange);
