import { Types } from "mongoose";

import { LibraryPlaylistModel, UserModel } from "../../database/Models";
import { SpotifyAPI, SpotifyPlaylist } from "../../tools/apis/spotifyApi";
import { YourSpotifyError } from "../../tools/errors/error";
import { logger } from "../../tools/logger";
import { chunk } from "../../tools/misc";

// A user or a job waits: a used-up quota must fail at once.
export const REQUEST_CONFIG = { waitForQuota: false } as const;
const CHUNK = 100;

export class PlaylistNotFoundError extends YourSpotifyError {
  type = "NOT_FOUND" as const;
  code = "PLAYLIST_NOT_FOUND";
}

export class NotOwnPlaylistError extends YourSpotifyError {
  type = "FORBIDDEN" as const;
  code = "NOT_OWN_PLAYLIST";

  constructor() {
    super("The app changes only your own playlists");
  }
}

export interface PlaylistChange {
  /** Track IDs that are in (or gone from) the playlist now because of us. */
  changed: string[];
  /** Tracks that were there (or gone) already. */
  unchanged: string[];
  failed: string[];
  error?: string;
}

const changes = new Map<string, Promise<unknown>>();

/** Two changes of one playlist at the same time could add a song twice. */
export function inOrder<T>(
  playlistId: string,
  work: () => Promise<T>,
): Promise<T> {
  const result = (changes.get(playlistId) ?? Promise.resolve()).then(work);
  const settled = result.catch(() => {});
  changes.set(playlistId, settled);
  settled.then(() => {
    if (changes.get(playlistId) === settled) {
      changes.delete(playlistId);
    }
  });
  return result;
}

/** Local IDs mean nothing to Spotify. */
export const isSpotifyId = (id: string) => /^[A-Za-z0-9]{22}$/.test(id);

/** The playlist as it is in Spotify now. Throws if it is not the user's. */
async function getOwnPlaylist(
  api: SpotifyAPI,
  userId: string,
  playlistId: string,
) {
  const [playlist, user] = await Promise.all([
    api.playlist(playlistId, REQUEST_CONFIG),
    UserModel.findById(userId, { spotifyId: 1 }).lean(),
  ]);
  if (!playlist) {
    throw new PlaylistNotFoundError("This playlist does not exist any more");
  }
  if (playlist.owner.id !== user?.spotifyId) {
    throw new NotOwnPlaylistError();
  }
  return playlist;
}

const libraryFilter = (userId: string, playlistId: string) => ({
  owner: new Types.ObjectId(userId),
  id: playlistId,
});

/**
 * The track IDs in the playlist now. The local copy is used when Spotify
 * says that nothing changed since, because long playlists need many requests.
 */
async function readTrackIds(
  api: SpotifyAPI,
  userId: string,
  playlist: SpotifyPlaylist,
) {
  const stored = await LibraryPlaylistModel.findOne(
    libraryFilter(userId, playlist.id),
    { items: 1, itemsSnapshotId: 1 },
  ).lean();
  if (stored?.items && stored.itemsSnapshotId === playlist.snapshot_id) {
    return stored.items.map((item) => item.id);
  }
  const items = await api.playlistItems(playlist.id, REQUEST_CONFIG);
  return items.flatMap(({ item }) => (item?.id ? [item.id] : []));
}

/** Keeps the local copy right until the next sync reads the playlist. */
async function updateLocalCopy(
  userId: string,
  playlistId: string,
  { added = [], removed = [] }: { added?: string[]; removed?: string[] },
) {
  const filter = {
    ...libraryFilter(userId, playlistId),
    items: { $exists: true },
  };
  if (removed.length > 0) {
    await LibraryPlaylistModel.updateOne(filter, {
      $pull: { items: { id: { $in: removed } } },
      $inc: { total: -removed.length },
    });
  }
  if (added.length > 0) {
    const addedAt = new Date();
    await LibraryPlaylistModel.updateOne(filter, {
      $push: { items: { $each: added.map((id) => ({ id, addedAt })) } },
      $inc: { total: added.length },
    });
  }
}

/** Runs a request per 100 tracks, and remembers what worked. */
async function changeInChunks(
  ids: string[],
  request: (part: string[]) => Promise<void>,
): Promise<Omit<PlaylistChange, "unchanged">> {
  const changed: string[] = [];
  for (const part of chunk(ids, CHUNK)) {
    try {
      await request(part);
      changed.push(...part);
    } catch (e) {
      logger.error("Could not change a playlist", e);
      const failed = ids.filter((id) => !changed.includes(id));
      return { changed, failed, error: String(e?.message ?? e) };
    }
  }
  return { changed, failed: [] };
}

/** Adds the tracks that are not in the playlist yet. */
export function addTracks(
  userId: string,
  playlistId: string,
  trackIds: string[],
): Promise<PlaylistChange> {
  return inOrder(playlistId, async () => {
    const api = new SpotifyAPI(userId);
    const playlist = await getOwnPlaylist(api, userId, playlistId);
    const present = new Set(await readTrackIds(api, userId, playlist));
    const wanted = [...new Set(trackIds)].filter(isSpotifyId);
    const result = await changeInChunks(
      wanted.filter((id) => !present.has(id)),
      (part) => api.addToPlaylist(playlistId, part, REQUEST_CONFIG),
    );
    await updateLocalCopy(userId, playlistId, { added: result.changed });
    return { ...result, unchanged: wanted.filter((id) => present.has(id)) };
  });
}

/** Removes the tracks that are in the playlist. */
export function removeTracks(
  userId: string,
  playlistId: string,
  trackIds: string[],
): Promise<PlaylistChange> {
  return inOrder(playlistId, async () => {
    const api = new SpotifyAPI(userId);
    const playlist = await getOwnPlaylist(api, userId, playlistId);
    const present = new Set(await readTrackIds(api, userId, playlist));
    const wanted = [...new Set(trackIds)];
    const result = await changeInChunks(
      wanted.filter((id) => present.has(id)),
      (part) => api.removeFromPlaylist(playlistId, part, REQUEST_CONFIG),
    );
    await updateLocalCopy(userId, playlistId, { removed: result.changed });
    return { ...result, unchanged: wanted.filter((id) => !present.has(id)) };
  });
}

/** Turns a request that failed completely into a change that did nothing. */
export async function settle(
  change: Promise<PlaylistChange>,
  trackIds: string[],
): Promise<PlaylistChange> {
  try {
    return await change;
  } catch (e) {
    logger.error("Could not change a playlist", e);
    return {
      changed: [],
      unchanged: [],
      failed: trackIds,
      error: String(e?.message ?? e),
    };
  }
}

/** Whether the playlist has something that is not one of these tracks. */
export function hasOtherItems(
  userId: string,
  playlistId: string,
  trackIds: string[],
) {
  return inOrder(playlistId, async () => {
    const api = new SpotifyAPI(userId);
    const { id } = await getOwnPlaylist(api, userId, playlistId);
    const known = new Set(trackIds);
    // Not from the local copy, which leaves out local files and episodes.
    const items = await api.playlistItems(id, REQUEST_CONFIG);
    return items.some(({ item }) => !item?.id || !known.has(item.id));
  });
}

/** The track IDs of one of the user's playlists. */
export function getTrackIds(userId: string, playlistId: string) {
  return inOrder(playlistId, async () => {
    const api = new SpotifyAPI(userId);
    return readTrackIds(
      api,
      userId,
      await getOwnPlaylist(api, userId, playlistId),
    );
  });
}
