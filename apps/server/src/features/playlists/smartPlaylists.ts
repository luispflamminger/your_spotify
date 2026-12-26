import { Types } from "mongoose";

import {
  LibraryPlaylistModel,
  SmartPlaylistModel,
} from "../../database/Models";
import {
  SmartPlaylist,
  SmartPlaylistSong,
} from "../../database/schemas/smartPlaylists";
import { SpotifyAPI } from "../../tools/apis/spotifyApi";
import { YourSpotifyError } from "../../tools/errors/error";
import { logger } from "../../tools/logger";
import { addActivity, updateActivity } from "../activity";
import { getTrackInfos, TrackInfo } from "../library/queries";
import { plural } from "../library/text";
import { clusterByGenre } from "./clusters";
import { getContext, Song } from "./context";
import {
  rulesSchema,
  SmartPlaylistInput,
  smartPlaylistSchema,
} from "./definitions";
import { findDiscoveries } from "./discoveries";
import { buildMix, MixSong } from "./mix";
import { buildFromRules } from "./rules";
import {
  addTracks,
  getTrackIds,
  inOrder,
  isSpotifyId,
  PlaylistNotFoundError,
  removeTracks,
  REQUEST_CONFIG,
  settle,
} from "./spotifyPlaylists";

/** A bit less than a day, so that a job that starts late skips no day. */
const REFRESH_AFTER_MS = 20 * 60 * 60 * 1000;
const COVER_IMAGES = 4;
const MIN_CLUSTER_SONGS = 15;
const MAX_CLUSTERS = 16;

class SmartPlaylistNotFoundError extends YourSpotifyError {
  type = "NOT_FOUND" as const;
}

class EmptyPlaylistError extends YourSpotifyError {
  type = "CONFLICT" as const;
  code = "EMPTY_PLAYLIST";

  constructor() {
    super("No song matches");
  }
}

interface BuildOptions {
  /** Songs that must not be in the playlist. */
  excluded?: string[];
  /** Look for songs that the user does not know. Needs some seconds. */
  discover?: boolean;
}

async function build(
  userId: string,
  { kind, definition }: SmartPlaylistInput,
  { excluded = [], discover = false }: BuildOptions = {},
): Promise<{ songs: MixSong[]; total: number }> {
  const context = await getContext(userId);
  const unwanted = new Set(excluded);
  // Another release of an unwanted song is unwanted, too.
  const unwantedKeys = new Set(
    excluded.flatMap((id) => context.songs.get(id)?.key ?? []),
  );
  const isAllowed = (song: Song) =>
    !unwanted.has(song.id) &&
    !unwantedKeys.has(song.key) &&
    // Spotify cannot play songs that it does not know by ID.
    isSpotifyId(song.id);
  if (kind !== "mix") {
    const songs = new Map(
      [...context.songs].filter(([, song]) => isAllowed(song)),
    );
    return buildFromRules({ ...context, songs }, definition);
  }
  const found = discover
    ? await findDiscoveries(context, definition)
    : { context, songs: [] };
  const mix = buildMix(found.context, definition, {
    discoveries: found.songs,
    isAllowed,
  });
  return { songs: mix, total: mix.length };
}

export interface PreviewSong {
  track: TrackInfo;
  reason: string;
  isNew: boolean;
}

/** The songs that a smart playlist would have now. Changes nothing. */
export async function previewSmartPlaylist(
  userId: string,
  input: SmartPlaylistInput,
  options: BuildOptions,
) {
  const { songs, total } = await build(userId, input, options);
  const infos = await getTrackInfos(songs.map((song) => song.id));
  return {
    total,
    songs: songs.flatMap(({ id, reason, isNew }): PreviewSong[] => {
      const track = infos.get(id);
      return track ? [{ track, reason, isNew }] : [];
    }),
  };
}

const toStored = ({ id, reason }: MixSong): SmartPlaylistSong => ({
  id,
  reason,
});

/** The parsed description of a stored playlist. */
const inputOf = ({ kind, name, definition }: SmartPlaylist) =>
  smartPlaylistSchema.parse({ kind, name, definition });

async function findOwn(userId: string, id: string) {
  const playlist = await SmartPlaylistModel.findOne({
    _id: new Types.ObjectId(id),
    owner: new Types.ObjectId(userId),
  }).lean<SmartPlaylist>();
  if (!playlist) {
    throw new SmartPlaylistNotFoundError("Unknown smart playlist");
  }
  return playlist;
}

const DESCRIPTIONS = {
  mix: "Made from your seeds",
  genre: "Your songs of this genre",
  rules: "Made from your rules",
};

/** Creates the playlist in Spotify and fills it. */
export async function createSmartPlaylist(
  userId: string,
  input: SmartPlaylistInput,
  {
    autoUpdate,
    excluded = [],
    discover,
  }: BuildOptions & { autoUpdate: boolean },
) {
  const { songs } = await build(userId, input, { excluded, discover });
  if (songs.length === 0) {
    throw new EmptyPlaylistError();
  }
  const songIds = songs.map((song) => song.id);
  const api = new SpotifyAPI(userId);
  const { id: spotifyId } = await api.createPlaylist(
    input.name,
    [],
    {
      public: false,
      description: `${DESCRIPTIONS[input.kind]}. ${autoUpdate ? "Updated every day" : "Made"} by Your Spotify.`,
    },
    REQUEST_CONFIG,
  );
  // Recorded before the songs are added, so that the user can find and undo
  // the playlist whatever fails now.
  const _id = new Types.ObjectId();
  const undo = {
    type: "created",
    playlistId: spotifyId,
    smartPlaylistId: _id.toString(),
    trackIds: songIds,
  };
  const activityId = await addActivity(userId, {
    kind: "playlists.created",
    title: `Created “${input.name}”`,
    link: `/playlists/smart/${_id.toString()}`,
    undo,
  });
  await SmartPlaylistModel.create({
    _id,
    owner: new Types.ObjectId(userId),
    ...input,
    discover,
    autoUpdate,
    excluded,
    songs: songs.map(toStored),
    spotifyId,
    pending: { add: songIds, remove: [] },
    // The daily job must not start while the songs are added.
    refreshedAt: new Date(),
  });
  const change = await settle(addTracks(userId, spotifyId, songIds), songIds);
  await SmartPlaylistModel.updateOne(
    { _id },
    change.error
      ? {
          $set: { managed: change.changed, lastError: change.error },
          // The next refresh adds what is missing.
          $unset: { refreshedAt: 1 },
        }
      : {
          $set: {
            managed: change.changed,
            refreshedAt: new Date(),
            lastChange: { added: change.changed.length, removed: 0 },
          },
          $unset: { pending: 1 },
        },
  );
  await updateActivity(activityId!, {
    title: `Created “${input.name}” with ${plural(change.changed.length, "song")}`,
  });
  return {
    id: _id.toString(),
    spotifyId,
    added: change.changed.length,
    failed: change.failed.length,
    error: change.error,
  };
}

/** The user deleted the playlist in Spotify, so it stays deleted. */
async function isDeletedInSpotify(userId: string, spotifyId: string) {
  return Boolean(
    await LibraryPlaylistModel.exists({
      owner: new Types.ObjectId(userId),
      id: spotifyId,
      removedAt: { $ne: null },
    }),
  );
}

async function detach(_id: Types.ObjectId) {
  await SmartPlaylistModel.updateOne(
    { _id },
    { $set: { detachedAt: new Date(), autoUpdate: false } },
  );
}

export interface RefreshResult {
  added: number;
  removed: number;
  /** No song matches any more, so the playlist stays as it is. */
  kept?: boolean;
  error?: string;
}

const UNCHANGED: RefreshResult = { added: 0, removed: 0 };
const NO_SONGS = "No song matches any more";

const running = new Map<string, Promise<RefreshResult>>();

/** Only one refresh or undo at a time may change what the app stored. */
export const withPlaylistState = <T>(id: string, work: () => Promise<T>) =>
  inOrder(`smart:${id}`, work);

/**
 * Builds the playlist again and changes only the difference in Spotify, or
 * joins the refresh that runs already. Songs that the user added there stay,
 * and songs that the user removed there do not come back.
 */
export function refreshSmartPlaylist(
  userId: string,
  id: string,
): Promise<RefreshResult> {
  const key = `${userId}:${id}`;
  let refresh = running.get(key);
  if (!refresh) {
    refresh = withPlaylistState(id, () => runRefresh(userId, id)).finally(() =>
      running.delete(key),
    );
    running.set(key, refresh);
  }
  return refresh;
}

async function runRefresh(userId: string, id: string): Promise<RefreshResult> {
  const playlist = await findOwn(userId, id);
  const { _id, spotifyId } = playlist;
  if (!spotifyId || playlist.detachedAt) {
    return UNCHANGED;
  }
  if (await isDeletedInSpotify(userId, spotifyId)) {
    await detach(_id);
    return UNCHANGED;
  }
  const save = (changes: Partial<SmartPlaylist>) =>
    SmartPlaylistModel.updateOne({ _id }, { $set: changes });
  try {
    const present = new Set(await getTrackIds(userId, spotifyId));
    const { add = [], remove = [] } = playlist.pending ?? {};
    const removedByApp = new Set(remove);
    const removedByUser = playlist.managed.filter(
      (song) => !present.has(song) && !removedByApp.has(song),
    );
    const excluded = [...new Set([...playlist.excluded, ...removedByUser])];
    const managed = [...new Set([...playlist.managed, ...add])].filter((song) =>
      present.has(song),
    );
    const { songs } = await build(userId, inputOf(playlist), {
      excluded,
      discover: playlist.discover,
    });
    if (songs.length === 0) {
      // More likely missing data than a wish for an empty playlist.
      await save({ lastError: NO_SONGS });
      return { ...UNCHANGED, kept: true, error: NO_SONGS };
    }
    const target = new Set(songs.map((song) => song.id));
    const missing = [...target].filter((song) => !present.has(song));
    const outdated = managed.filter((song) => !target.has(song));
    // Each step is stored before the next one, so that a crash between them
    // does not turn songs of the app into songs of the user or the reverse.
    await save({
      excluded,
      managed,
      pending: { add: missing, remove: outdated },
    });
    const added = await settle(addTracks(userId, spotifyId, missing), missing);
    const managedNow = [...managed, ...added.changed];
    await save({ managed: managedNow });
    // The new songs first: a playlist must not be empty after an error.
    const removed = added.error
      ? { changed: [], error: undefined }
      : await settle(removeTracks(userId, spotifyId, outdated), outdated);
    const gone = new Set(removed.changed);
    const lastError = added.error ?? removed.error;
    await SmartPlaylistModel.updateOne(
      { _id },
      {
        $set: {
          songs: songs.map(toStored),
          managed: managedNow.filter((song) => !gone.has(song)),
          refreshedAt: new Date(),
          lastChange: {
            added: added.changed.length,
            removed: removed.changed.length,
          },
          ...(lastError ? { lastError } : {}),
        },
        // After an error, it is not certain what Spotify did.
        ...(lastError ? {} : { $unset: { lastError: 1, pending: 1 } }),
      },
    );
    if (added.changed.length + removed.changed.length > 0) {
      await addActivity(userId, {
        kind: "playlists.refreshed",
        title: `Updated “${playlist.name}”`,
        detail: `${added.changed.length} added, ${removed.changed.length} removed`,
        link: `/playlists/smart/${id}`,
        undo: {
          type: "refreshed",
          smartPlaylistId: id,
          playlistId: spotifyId,
          added: added.changed,
          removed: removed.changed,
        },
      });
    }
    return {
      added: added.changed.length,
      removed: removed.changed.length,
      error: lastError,
    };
  } catch (e) {
    if (e instanceof PlaylistNotFoundError) {
      await detach(_id);
      return UNCHANGED;
    }
    await save({ lastError: String(e?.message ?? e) });
    throw e;
  }
}

/** Refreshes the playlists of a user whose last refresh is a day ago. */
export async function refreshDuePlaylists(userId: string) {
  const due = await SmartPlaylistModel.find(
    {
      owner: new Types.ObjectId(userId),
      autoUpdate: true,
      detachedAt: null,
      $or: [
        { refreshedAt: null },
        { refreshedAt: { $lt: new Date(Date.now() - REFRESH_AFTER_MS) } },
      ],
    },
    { _id: 1, name: 1 },
  ).lean();
  let refreshed = 0;
  for (const { _id, name } of due) {
    try {
      await refreshSmartPlaylist(userId, _id.toString());
      refreshed += 1;
    } catch (e) {
      logger.error(`Could not refresh the smart playlist ${name}`, e);
    }
  }
  return { refreshed, failed: due.length - refreshed };
}

async function coversOf(songIds: string[]) {
  const infos = await getTrackInfos(songIds);
  const images = songIds.flatMap((id) => infos.get(id)?.album.image ?? []);
  return [...new Set(images)].slice(0, COVER_IMAGES);
}

export async function getSmartPlaylists(userId: string) {
  const playlists = await SmartPlaylistModel.find({
    owner: new Types.ObjectId(userId),
  })
    .sort({ createdAt: -1 })
    .lean<SmartPlaylist[]>();
  return Promise.all(
    playlists.map(async ({ _id, songs, ...playlist }) => ({
      id: _id.toString(),
      kind: playlist.kind,
      name: playlist.name,
      definition: playlist.definition,
      autoUpdate: playlist.autoUpdate,
      spotifyId: playlist.spotifyId,
      songs: songs.length,
      images: await coversOf(
        songs.slice(0, COVER_IMAGES * 3).map((song) => song.id),
      ),
      detached: Boolean(playlist.detachedAt),
      refreshedAt: playlist.refreshedAt,
      lastChange: playlist.lastChange,
      lastError: playlist.lastError,
    })),
  );
}

export async function getSmartPlaylist(userId: string, id: string) {
  const {
    _id,
    managed: _managed,
    owner: _owner,
    ...playlist
  } = await findOwn(userId, id);
  const infos = await getTrackInfos(playlist.songs.map((song) => song.id));
  return {
    id: _id.toString(),
    kind: playlist.kind,
    name: playlist.name,
    definition: playlist.definition,
    autoUpdate: playlist.autoUpdate,
    spotifyId: playlist.spotifyId,
    detached: Boolean(playlist.detachedAt),
    refreshedAt: playlist.refreshedAt,
    lastChange: playlist.lastChange,
    lastError: playlist.lastError,
    excluded: playlist.excluded.length,
    songs: playlist.songs.flatMap(({ id: trackId, reason }) => {
      const track = infos.get(trackId);
      return track ? [{ track, reason, isNew: false }] : [];
    }),
  };
}

export async function updateSmartPlaylist(
  userId: string,
  id: string,
  { autoUpdate }: { autoUpdate: boolean },
) {
  const { _id } = await findOwn(userId, id);
  await SmartPlaylistModel.updateOne({ _id }, { $set: { autoUpdate } });
}

/** The app forgets the playlist. It stays in Spotify as a normal playlist. */
export async function forgetSmartPlaylist(userId: string, id: string) {
  const { _id } = await findOwn(userId, id);
  await SmartPlaylistModel.deleteOne({ _id });
}

/** Genre playlists that the liked songs could fill, biggest first. */
export async function suggestGenrePlaylists(userId: string) {
  const [context, existing] = await Promise.all([
    getContext(userId),
    SmartPlaylistModel.find(
      { owner: new Types.ObjectId(userId), kind: "genre" },
      { definition: 1 },
    ).lean<SmartPlaylist[]>(),
  ]);
  const taken = new Set(
    existing.map((playlist) => String(playlist.definition.genres)),
  );
  const liked = [...context.songs.values()].filter((song) => song.likedAt);
  const clusters = clusterByGenre(context, liked, {
    minSongs: MIN_CLUSTER_SONGS,
    maxClusters: MAX_CLUSTERS,
  });
  const suggestions = clusters
    .filter((cluster) => !taken.has(String(cluster.genres)))
    .map(({ name, genres }) => {
      const definition = rulesSchema.parse({ genres, limit: 200 });
      return { name, definition, ...buildFromRules(context, definition) };
    })
    // The rules want more of the genre in a song than the groups do.
    .filter(({ total }) => total >= MIN_CLUSTER_SONGS);
  // A wide genre contains the songs of the narrow ones. The narrow ones choose
  // their covers first, so that the pictures differ.
  const shown = new Set<string>();
  const images = new Map<string, string[]>();
  for (const { name, songs } of suggestions.toSorted(
    (a, b) => a.total - b.total,
  )) {
    const infos = await getTrackInfos(songs.map((song) => song.id));
    const covers = songs.flatMap(({ id }) => infos.get(id)?.album.image ?? []);
    const fresh = [...new Set(covers)].filter((cover) => !shown.has(cover));
    const own = (fresh.length > 0 ? fresh : covers).slice(0, COVER_IMAGES);
    own.forEach((cover) => shown.add(cover));
    images.set(name, own);
  }
  return suggestions.map(({ name, definition, total }) => ({
    name,
    definition,
    total,
    images: images.get(name)!,
  }));
}
