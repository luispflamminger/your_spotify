import { Types } from "mongoose";

import { LibraryItemModel } from "../../database/Models";
import { logger } from "../../tools/logger";
import { getLikedTracks, LikedTrack } from "./queries";

type NewLikedTracksHandler = (
  userId: string,
  tracks: LikedTrack[],
) => Promise<void>;

const handlers = new Set<NewLikedTracksHandler>();

/**
 * Calls `handler` after a sync that found newly liked songs, newest first.
 * The songs of the first import of a library are not new.
 *
 * When a handler throws or the server stops, all handlers get the same songs
 * again after the next sync. So a handler must accept a song twice.
 *
 * Returns a function that removes the handler.
 */
export function onNewLikedTracks(handler: NewLikedTracksHandler) {
  handlers.add(handler);
  return () => {
    handlers.delete(handler);
  };
}

/** Gives the songs that no handler has seen yet to all handlers. */
export async function announceNewLikedTracks(userId: string) {
  const filter = {
    owner: new Types.ObjectId(userId),
    kind: "track",
    announced: false,
  } as const;
  const newIds = new Set(await LibraryItemModel.distinct("id", filter));
  if (newIds.size === 0) {
    return;
  }
  const tracks = (await getLikedTracks(userId)).filter((track) =>
    newIds.has(track.id),
  );
  if (tracks.length > 0) {
    for (const handler of handlers) {
      try {
        await handler(userId, tracks);
      } catch (e) {
        logger.error("A handler of new liked songs failed", e);
        return;
      }
    }
  }
  await LibraryItemModel.updateMany(
    { ...filter, id: { $in: [...newIds] } },
    { $set: { announced: true } },
  );
}
