import { Types } from "mongoose";

import {
  LibraryItemModel,
  LibraryPlaylistModel,
  LibraryStateModel,
  TrackModel,
  UserModel,
} from "../../database/Models";
import {
  LibraryKind,
  LibraryList,
  LibraryListState,
} from "../../database/schemas/library";
import {
  isCatalogTrack,
  upsertArtistsFromSpotify,
} from "../../spotify/catalog";
import { HAS_NAME, isUnknownName } from "../../spotify/unknownNames";
import { HttpError } from "../../tools/apis/queueHttpClient";
import {
  SavedAlbum,
  SavedTrack,
  SpotifyAPI,
  SpotifyPlaylist,
} from "../../tools/apis/spotifyApi";
import { logger } from "../../tools/logger";
import { chunk } from "../../tools/misc";
import { compact } from "../../tools/utils";
import { storeCatalog } from "./catalog";
import { announceNewLikedTracks } from "./events";
import { isPermissionError } from "./permissions";
import { getLibraryState, reportReading, whileSyncing } from "./status";

const MINUTE_MS = 60 * 1000;
/** Only a read of the complete list finds removed items. */
const FULL_SYNC_INTERVAL_MS = 24 * 60 * MINUTE_MS;
/**
 * Spotify sorts followed artists and playlists in no useful way, so each
 * read must be complete. They change rarely: once an hour is enough. A bit
 * less, so that a job that starts late does not skip an hour.
 */
const UNSORTED_LISTS_INTERVAL_MS = 55 * MINUTE_MS;
const MAX_ERROR_LENGTH = 300;

// The next run can continue: do not hold the job for hours.
const REQUEST_CONFIG = { waitForQuota: false } as const;

interface SyncedItem {
  id: string;
  /** Unset for followed artists. */
  addedAt?: Date;
}

interface ListSync {
  userId: string;
  owner: Types.ObjectId;
  api: SpotifyAPI;
  startedAt: Date;
  /** Read the complete list, not only the newest items. */
  full: boolean;
  /** The list was never read completely. */
  initial: boolean;
}

/** Stores items that are in the library now. Returns how many are new. */
async function storeItems(
  { owner, startedAt, initial }: ListSync,
  kind: LibraryKind,
  items: SyncedItem[],
) {
  if (items.length === 0) {
    return 0;
  }
  const now = new Date();
  // Spotify does not say since when an artist is followed, and nobody knows it
  // for the artists of the first sync.
  const dateOfNew = ({ addedAt }: SyncedItem) =>
    addedAt || !initial ? { addedAt: addedAt ?? now } : {};
  // An item that the app removed while this sync was reading can still be on
  // the page that was read before. Only an older removal is out of date.
  const returned = await LibraryItemModel.bulkWrite(
    items.map((item) => ({
      updateOne: {
        filter: { owner, kind, id: item.id, removedAt: { $lt: startedAt } },
        update: {
          $set: {
            ...dateOfNew(item),
            firstSeenAt: now,
            announced: kind !== "track",
          },
          $unset: { removedAt: 1 },
        },
      },
    })),
    { ordered: false },
  );
  const stored = await LibraryItemModel.bulkWrite(
    items.map((item) => ({
      updateOne: {
        filter: { owner, kind, id: item.id },
        update: {
          $setOnInsert: {
            firstSeenAt: now,
            announced: initial || kind !== "track",
            ...(item.addedAt ? {} : dateOfNew(item)),
          },
          // Changes made by this app are stored with its own time first.
          ...(item.addedAt ? { $set: { addedAt: item.addedAt } } : {}),
        },
        upsert: true,
      },
    })),
    { ordered: false },
  );
  return returned.modifiedCount + stored.upsertedCount;
}

const uriOf = (kind: LibraryKind | "playlist", id: string) =>
  `spotify:${kind}:${id}`;

/**
 * Marks the items as removed that a complete read did not find. Items can
 * move to another page while the pages are read, and Spotify can answer with
 * an empty list by mistake. So ask Spotify about each missing item first.
 */
async function markRemovedItems(
  { owner, api, startedAt }: ListSync,
  kind: LibraryKind,
  foundIds: Set<string>,
) {
  const known = await LibraryItemModel.find(
    { owner, kind, removedAt: null, firstSeenAt: { $lt: startedAt } },
    { id: 1 },
  ).lean();
  const missing = known
    .map((item) => item.id)
    .filter((id) => !foundIds.has(id));
  const stillThere = await api.findInLibrary(
    missing.map((id) => uriOf(kind, id)),
    REQUEST_CONFIG,
  );
  const removed = missing.filter((id) => !stillThere.has(uriOf(kind, id)));
  await LibraryItemModel.updateMany(
    { owner, kind, id: { $in: removed }, removedAt: null },
    { $set: { removedAt: new Date() } },
  );
  return removed.length;
}

const LIST_OF = {
  track: "tracks",
  album: "albums",
  artist: "artists",
} as const;

/**
 * Reads a list that Spotify sorts from new to old. Without a full sync it
 * stops at the first page with a known item.
 */
async function syncSortedList<T>(
  sync: ListSync,
  kind: LibraryKind,
  pages: AsyncIterable<{ items: T[]; total: number }>,
  toItem: (entry: T) => SyncedItem | undefined,
  storeEntries: (entries: T[]) => Promise<void>,
) {
  const foundIds = new Set<string>();
  const unstored: T[] = [];
  let added = 0;
  let done = 0;
  const store = async (entries: T[]) => {
    const valid = entries.filter((entry) => toItem(entry) !== undefined);
    await storeEntries(valid);
    added += await storeItems(
      sync,
      kind,
      valid.map((entry) => toItem(entry)!),
    );
  };

  for await (const { items: entries, total } of pages) {
    const ids = entries.flatMap((entry) => toItem(entry)?.id ?? []);
    ids.forEach((id) => foundIds.add(id));
    if (sync.full) {
      // Store each page, so that a failure does not lose the first ones.
      await store(entries);
      done += entries.length;
      reportReading(sync.userId, { list: LIST_OF[kind], done, total });
      continue;
    }
    // Store the pages only after the last one. Else a failure in between
    // makes the first page known, and the next sync stops there.
    unstored.push(...entries);
    const known = await LibraryItemModel.exists({
      owner: sync.owner,
      kind,
      id: { $in: ids },
      removedAt: null,
    });
    if (known) {
      break;
    }
  }
  await store(unstored);
  const removed = sync.full ? await markRemovedItems(sync, kind, foundIds) : 0;
  return { added, removed };
}

const syncTracks = (sync: ListSync) =>
  syncSortedList<SavedTrack>(
    sync,
    "track",
    sync.api.savedTracksPages(REQUEST_CONFIG),
    ({ track, added_at }) =>
      isCatalogTrack(track)
        ? { id: track.id, addedAt: new Date(added_at) }
        : undefined,
    (entries) => storeCatalog({ tracks: entries.map((entry) => entry.track) }),
  );

const syncAlbums = (sync: ListSync) =>
  syncSortedList<SavedAlbum>(
    sync,
    "album",
    sync.api.savedAlbumsPages(REQUEST_CONFIG),
    ({ album, added_at }) =>
      album?.id && !isUnknownName(album.name)
        ? { id: album.id, addedAt: new Date(added_at) }
        : undefined,
    (entries) =>
      storeCatalog({
        albums: entries.map((entry) => entry.album),
        tracks: entries.flatMap(({ album: { tracks, ...album } }) =>
          (tracks?.items ?? []).map((track) => ({
            ...track,
            album: { ...album, tracks: [] },
          })),
        ),
      }),
  );

async function syncArtists(sync: ListSync) {
  const artists = compact(
    await sync.api.followedArtists(REQUEST_CONFIG),
  ).filter(({ id, name }) => id && !isUnknownName(name));
  await upsertArtistsFromSpotify(artists);
  const items = artists.map(({ id }) => ({ id }));
  const added = await storeItems(sync, "artist", items);
  const foundIds = new Set(items.map((item) => item.id));
  const removed = await markRemovedItems(sync, "artist", foundIds);
  return { added, removed };
}

async function storePlaylists(
  { owner, startedAt }: ListSync,
  playlists: SpotifyPlaylist[],
  spotifyId: string | null | undefined,
) {
  if (playlists.length === 0) {
    return 0;
  }
  const result = await LibraryPlaylistModel.bulkWrite(
    playlists.map((playlist, position) => ({
      updateOne: {
        filter: { owner, id: playlist.id },
        update: {
          $set: {
            name: playlist.name?.trim() || "Playlist without a name",
            description: playlist.description ?? "",
            image: playlist.images?.[0]?.url ?? "",
            creatorId: playlist.owner?.id ?? "",
            creatorName: playlist.owner?.display_name ?? "",
            own: Boolean(spotifyId) && playlist.owner?.id === spotifyId,
            collaborative: playlist.collaborative,
            public: playlist.public ?? false,
            snapshotId: playlist.snapshot_id,
            total: playlist.items?.total ?? 0,
            position,
          },
          $setOnInsert: { firstSeenAt: startedAt },
          $unset: { removedAt: 1 },
        },
        upsert: true,
      },
    })),
    { ordered: false },
  );
  return result.upsertedCount;
}

async function markRemovedPlaylists(
  { owner, api, startedAt }: ListSync,
  foundIds: string[],
) {
  const missing = await LibraryPlaylistModel.distinct("id", {
    owner,
    id: { $nin: foundIds },
    removedAt: null,
    firstSeenAt: { $lt: startedAt },
  });
  const stillThere = await api.findInLibrary(
    missing.map((id) => uriOf("playlist", id)),
    REQUEST_CONFIG,
  );
  const removed = missing.filter(
    (id) => !stillThere.has(uriOf("playlist", id)),
  );
  await LibraryPlaylistModel.updateMany(
    { owner, id: { $in: removed } },
    { $set: { removedAt: new Date() } },
  );
  return removed.length;
}

/** Reads the tracks of the user's playlists that changed since the last read. */
async function syncPlaylistItems({ userId, owner, api }: ListSync) {
  const changed = await LibraryPlaylistModel.find(
    {
      owner,
      removedAt: null,
      $and: [
        { $or: [{ own: true }, { collaborative: true }] },
        { $expr: { $ne: ["$snapshotId", "$itemsSnapshotId"] } },
      ],
    },
    { id: 1, snapshotId: 1 },
  ).lean();
  for (const [done, { id, snapshotId }] of changed.entries()) {
    reportReading(userId, { list: "playlists", done, total: changed.length });
    let entries;
    try {
      entries = await api.playlistItems(id, REQUEST_CONFIG);
    } catch (e) {
      if (e instanceof HttpError && [403, 404].includes(e.status)) {
        // Only this playlist is not available. Keep what is known of it.
        logger.warn(`Could not read the tracks of a playlist: ${e.message}`);
        continue;
      }
      throw e;
    }
    // A song that is no longer available has no name, but it is still in the
    // playlist. Keep it if the catalogue has its name from before.
    const known = new Set(
      await TrackModel.distinct("id", {
        id: { $in: entries.flatMap(({ item }) => item?.id ?? []) },
        name: HAS_NAME,
      }),
    );
    const items = entries.flatMap(({ item, added_at }) =>
      (item && known.has(item.id)) || isCatalogTrack(item)
        ? [{ item, added_at }]
        : [],
    );
    for (const part of chunk(items, 200)) {
      await storeCatalog({ tracks: part.map((entry) => entry.item) });
    }
    await LibraryPlaylistModel.updateOne(
      { owner, id },
      {
        $set: {
          items: items.map(({ item, added_at }) => ({
            id: item.id,
            ...(added_at ? { addedAt: new Date(added_at) } : {}),
          })),
          itemsSnapshotId: snapshotId,
        },
      },
    );
  }
}

async function syncPlaylists(sync: ListSync) {
  const playlists = await sync.api.playlists(REQUEST_CONFIG);
  const user = await UserModel.findById(sync.userId, { spotifyId: 1 }).lean();
  const added = await storePlaylists(sync, playlists, user?.spotifyId);
  const removed = await markRemovedPlaylists(
    sync,
    playlists.map((playlist) => playlist.id),
  );
  await syncPlaylistItems(sync);
  return { added, removed };
}

const LIST_SYNCS = {
  tracks: { run: syncTracks, sorted: true },
  albums: { run: syncAlbums, sorted: true },
  artists: { run: syncArtists, sorted: false },
  playlists: { run: syncPlaylists, sorted: false },
} as const;

const isOver = (since: Date | undefined, intervalMs: number) =>
  !since || Date.now() - since.getTime() >= intervalMs;

async function syncList(
  userId: string,
  list: LibraryList,
  state: LibraryListState | undefined,
  complete: boolean,
) {
  const { run, sorted } = LIST_SYNCS[list];
  if (
    !complete &&
    !sorted &&
    state?.fullSyncedAt &&
    !isOver(state.syncedAt, UNSORTED_LISTS_INTERVAL_MS)
  ) {
    return { added: 0, removed: 0 };
  }
  const startedAt = new Date();
  const owner = new Types.ObjectId(userId);
  const full =
    complete || !sorted || isOver(state?.fullSyncedAt, FULL_SYNC_INTERVAL_MS);
  const result = await run({
    userId,
    owner,
    api: new SpotifyAPI(userId),
    startedAt,
    full,
    initial: !state?.fullSyncedAt,
  });
  await LibraryStateModel.updateOne(
    { owner },
    {
      $set: {
        [`lists.${list}.syncedAt`]: startedAt,
        ...(full ? { [`lists.${list}.fullSyncedAt`]: startedAt } : {}),
      },
      $unset: { [`lists.${list}.error`]: 1 },
    },
    { upsert: true },
  );
  return result;
}

const inProgress = new Map<string, Promise<LibrarySyncResult>>();

export interface LibrarySyncResult {
  added: Record<LibraryList, number>;
  removed: Record<LibraryList, number>;
  failed: LibraryList[];
}

/**
 * Updates the local copy of the user's library. The parts are independent:
 * one that fails keeps its last state and is tried again by the next sync.
 */
async function runSync(userId: string, complete: boolean) {
  const owner = new Types.ObjectId(userId);
  const state = await getLibraryState(userId);
  let permissionDenied = false;
  const none = { tracks: 0, albums: 0, artists: 0, playlists: 0 };
  const result: LibrarySyncResult = {
    added: { ...none },
    removed: { ...none },
    failed: [],
  };
  for (const list of Object.keys(LIST_SYNCS) as LibraryList[]) {
    reportReading(userId, { list, done: 0 });
    try {
      const { added, removed } = await syncList(
        userId,
        list,
        state?.lists?.[list],
        complete,
      );
      result.added[list] = added;
      result.removed[list] = removed;
    } catch (e) {
      logger.warn(`Could not sync the ${list} of the library`, e);
      result.failed.push(list);
      permissionDenied ||= isPermissionError(e);
      const error = String((e as Error)?.message ?? e);
      await LibraryStateModel.updateOne(
        { owner },
        { $set: { [`lists.${list}.error`]: error.slice(0, MAX_ERROR_LENGTH) } },
        { upsert: true },
      );
    }
  }
  if (permissionDenied || result.failed.length === 0) {
    await LibraryStateModel.updateOne(
      { owner },
      permissionDenied
        ? { $set: { permissionDeniedAt: new Date() } }
        : { $unset: { permissionDeniedAt: 1 } },
    );
  }
  await announceNewLikedTracks(userId);
  return result;
}

/**
 * Updates the local copy of the user's library, or joins the sync that runs
 * already. `complete` reads all lists completely, also when they are not due.
 */
export function syncLibrary(userId: string, { complete = false } = {}) {
  let sync = inProgress.get(userId);
  if (!sync) {
    sync = whileSyncing(userId, () => runSync(userId, complete)).finally(() =>
      inProgress.delete(userId),
    );
    inProgress.set(userId, sync);
  }
  return sync;
}
