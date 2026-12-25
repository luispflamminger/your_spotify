import { Types } from "mongoose";

import { LibraryStateModel, UserModel } from "../../database/Models";
import {
  LIBRARY_LISTS,
  LibraryList,
  LibraryState,
} from "../../database/schemas/library";

/** What the features that manage the library may do at Spotify. */
const REQUIRED_SCOPES = [
  "user-library-read",
  "user-library-modify",
  "user-follow-read",
  "user-follow-modify",
  "playlist-read-private",
  "playlist-read-collaborative",
  "playlist-modify-private",
  "playlist-modify-public",
];

export interface LibraryStatus {
  /** The user must sign in to Spotify again to grant new permissions. */
  needsReconnect: boolean;
  missingScopes: string[];
  /** Each part of the library was read completely at least once. */
  ready: boolean;
  syncing: boolean;
  /** Oldest of the last successful reads of the parts of the library. */
  syncedAt?: Date;
  /** Parts of the library whose last read failed. */
  failed: LibraryList[];
}

const running = new Set<string>();

/** Marks the user's library as syncing while `work` runs. */
export async function whileSyncing<T>(userId: string, work: () => Promise<T>) {
  running.add(userId);
  try {
    return await work();
  } finally {
    running.delete(userId);
  }
}

export const getLibraryState = (userId: string) =>
  LibraryStateModel.findOne({
    owner: new Types.ObjectId(userId),
  }).lean<LibraryState>();

export async function getMissingScopes(userId: string) {
  const user = await UserModel.findById(userId, { scopes: 1 }).lean();
  const granted = new Set(user?.scopes ?? []);
  return REQUIRED_SCOPES.filter((scope) => !granted.has(scope));
}

export async function getLibraryStatus(userId: string): Promise<LibraryStatus> {
  const [state, missingScopes] = await Promise.all([
    getLibraryState(userId),
    getMissingScopes(userId),
  ]);
  const lists = LIBRARY_LISTS.map((list) => state?.lists?.[list]);
  const syncTimes = lists.flatMap((list) =>
    list?.syncedAt ? [list.syncedAt.getTime()] : [],
  );
  return {
    needsReconnect:
      missingScopes.length > 0 || Boolean(state?.permissionDeniedAt),
    missingScopes,
    ready: lists.every((list) => list?.fullSyncedAt),
    syncing: running.has(userId),
    syncedAt:
      syncTimes.length > 0 ? new Date(Math.min(...syncTimes)) : undefined,
    failed: LIBRARY_LISTS.filter((_, i) => lists[i]?.error),
  };
}
