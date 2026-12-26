import { Types } from "mongoose";

import { LibraryStateModel, UserModel } from "../../database/Models";
import {
  LIBRARY_LISTS,
  LibraryList,
  LibraryState,
} from "../../database/schemas/library";
import { getConnection } from "../../tools/oauth/connection";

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

/** What a sync reads at the moment. */
export interface LibraryReading {
  list: LibraryList;
  /** Songs, albums, or playlists with their songs. */
  done: number;
  /** Unset until Spotify said how many there are. */
  total?: number;
}

export interface LibraryStatus {
  /** The user must sign in to Spotify again: permissions or tokens miss. */
  needsReconnect: boolean;
  missingScopes: string[];
  /** Each part of the library was read completely at least once. */
  ready: boolean;
  syncing: boolean;
  reading?: LibraryReading & { secondsLeft?: number };
  /** Parts of the library that were read completely. */
  complete: LibraryList[];
  /** Oldest of the last successful reads of the parts of the library. */
  syncedAt?: Date;
  /** Parts of the library whose last read failed. */
  failed: LibraryList[];
}

interface RunningSync {
  reading?: LibraryReading & { startedAt: number };
}

const running = new Map<string, RunningSync>();

/** Marks the user's library as syncing while `work` runs. */
export async function whileSyncing<T>(userId: string, work: () => Promise<T>) {
  running.set(userId, {});
  try {
    return await work();
  } finally {
    running.delete(userId);
  }
}

/** Tells the pages that wait for the first sync how far it is. */
export function reportReading(userId: string, reading: LibraryReading) {
  const sync = running.get(userId);
  if (sync) {
    const startedAt =
      sync.reading?.list === reading.list ? sync.reading.startedAt : Date.now();
    sync.reading = { ...reading, startedAt };
  }
}

function describeReading(userId: string): LibraryStatus["reading"] {
  const reading = running.get(userId)?.reading;
  if (!reading) {
    return undefined;
  }
  const { startedAt, ...progress } = reading;
  const { done, total } = progress;
  return done > 0 && total !== undefined
    ? {
        ...progress,
        secondsLeft: Math.round(
          (((Date.now() - startedAt) / 1000) * (total - done)) / done,
        ),
      }
    : progress;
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
  const [state, missingScopes, connection] = await Promise.all([
    getLibraryState(userId),
    getMissingScopes(userId),
    getConnection(userId),
  ]);
  const lists = LIBRARY_LISTS.map((list) => state?.lists?.[list]);
  const syncTimes = lists.flatMap((list) =>
    list?.syncedAt ? [list.syncedAt.getTime()] : [],
  );
  return {
    needsReconnect:
      connection?.state === "lost" ||
      missingScopes.length > 0 ||
      Boolean(state?.permissionDeniedAt),
    missingScopes,
    ready: lists.every((list) => list?.fullSyncedAt),
    syncing: running.has(userId),
    reading: describeReading(userId),
    complete: LIBRARY_LISTS.filter((_, i) => lists[i]?.fullSyncedAt),
    syncedAt:
      syncTimes.length > 0 ? new Date(Math.min(...syncTimes)) : undefined,
    failed: LIBRARY_LISTS.filter((_, i) => lists[i]?.error),
  };
}
