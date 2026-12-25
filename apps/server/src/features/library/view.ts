import { Types } from "mongoose";

import {
  ArtistModel,
  InfosModel,
  LibraryDismissalModel,
  LibraryItemModel,
  UserModel,
} from "../../database/Models";
import { LibraryKind } from "../../database/schemas/library";
import { getWithDefault } from "../../tools/env";
import {
  FollowedArtist,
  getFollowedArtists,
  getLikedTracks,
  getSavedAlbums,
  getPlaylistsWithItems,
  LikedTrack,
  PlaylistWithItems,
  SavedAlbum,
} from "./queries";
import { simplify } from "./recordings";
import { getSongs } from "./songs";

export interface PlayCount {
  plays: number;
  /** Listening time in milliseconds. */
  time: number;
  lastPlayedAt: Date;
}

export interface PlayStats extends PlayCount {
  /** The days with a play. */
  days: Set<number>;
}

const DAY_MS = 24 * 60 * 60 * 1000;

export const daysAgo = (days: number) => new Date(Date.now() - days * DAY_MS);

/** Calls `load` once, and only when the value is needed. */
function lazy<T>(load: () => PromiseLike<T>) {
  let value: Promise<T> | undefined;
  // Mongoose queries run again with each `then`, so make it a real promise.
  return () => (value ??= Promise.resolve(load()));
}

/**
 * One consistent view of a user's library for one request. Several rules
 * need the same data, so each part is read at most once.
 */
export interface LibraryView {
  userId: string;
  timezone: () => Promise<string>;
  liked: () => Promise<LikedTrack[]>;
  saved: () => Promise<SavedAlbum[]>;
  followed: () => Promise<FollowedArtist[]>;
  playlists: () => Promise<PlaylistWithItems[]>;
  /** Artists whose plays the user does not want to see. */
  hiddenArtists: () => Promise<Set<string>>;
  /** Entries that the user removed from the library. */
  removed: () => Promise<Record<LibraryKind, Set<string>>>;
  dismissed: (rule: string) => Promise<Set<string>>;
  firstPlayedAt: () => Promise<Date | undefined>;
  /** Plays per track ID of the last 12 months, without skipped ones. */
  playsOfYear: () => Promise<Map<string, PlayStats>>;
  /** Plays per track ID of all time. */
  plays: () => Promise<Map<string, PlayCount>>;
  /** The same as `plays`, but per song: see `songKey`. */
  playedSongs: () => Promise<Map<string, PlayCount>>;
}

/** Plays without a known listening time count as complete. */
const LISTENING_TIME = { $sum: { $ifNull: ["$msPlayed", "$durationMs"] } };

const toMap = <T extends { _id: string }>(rows: T[]) =>
  new Map(rows.map((row) => [row._id, row]));

export function createLibraryView(userId: string): LibraryView {
  const owner = new Types.ObjectId(userId);
  const user = lazy(() =>
    UserModel.findById(owner, { settings: 1, firstListenedAt: 1 }).lean(),
  );
  const getTimezone = async () =>
    (await user())?.settings.timezone ??
    getWithDefault("TIMEZONE", "Europe/Paris");
  const dismissals = lazy(async () => {
    const keysByRule = new Map<string, Set<string>>();
    const entries = await LibraryDismissalModel.find({ owner }).lean();
    for (const { rule, key } of entries) {
      keysByRule.set(rule, (keysByRule.get(rule) ?? new Set()).add(key));
    }
    return keysByRule;
  });

  const plays = lazy(async () =>
    toMap(
      await InfosModel.aggregate<PlayCount & { _id: string }>([
        { $match: { owner } },
        {
          $group: {
            _id: "$id",
            plays: { $sum: 1 },
            time: LISTENING_TIME,
            lastPlayedAt: { $max: "$played_at" },
          },
        },
      ]),
    ),
  );

  return {
    userId,
    timezone: getTimezone,
    liked: lazy(() => getLikedTracks(userId)),
    saved: lazy(() => getSavedAlbums(userId)),
    followed: lazy(() => getFollowedArtists(userId)),
    playlists: lazy(() => getPlaylistsWithItems(userId)),
    hiddenArtists: lazy(
      async () => new Set((await user())?.settings.blacklistedArtists ?? []),
    ),
    removed: lazy(async () => {
      const removed = { track: new Set(), album: new Set(), artist: new Set() };
      const items = await LibraryItemModel.find(
        { owner, removedAt: { $type: "date" } },
        { kind: 1, id: 1 },
      ).lean();
      items.forEach(({ kind, id }) => removed[kind].add(id));
      return removed as Record<LibraryKind, Set<string>>;
    }),
    dismissed: async (rule) => (await dismissals()).get(rule) ?? new Set(),
    firstPlayedAt: async () => (await user())?.firstListenedAt,
    playsOfYear: lazy(async () => {
      const timezone = await getTimezone();
      const rows = await InfosModel.aggregate<
        PlayCount & { _id: { id: string; day: Date } }
      >([
        {
          $match: {
            owner,
            played_at: { $gte: daysAgo(365) },
            skipped: { $ne: true },
          },
        },
        {
          $group: {
            _id: {
              id: "$id",
              day: {
                $dateTrunc: { date: "$played_at", unit: "day", timezone },
              },
            },
            plays: { $sum: 1 },
            time: LISTENING_TIME,
            lastPlayedAt: { $max: "$played_at" },
          },
        },
        { $sort: { "_id.day": 1 } },
      ]);
      const stats = new Map<string, PlayStats>();
      for (const { _id, plays: count, time, lastPlayedAt } of rows) {
        const track = stats.get(_id.id);
        stats.set(_id.id, {
          plays: (track?.plays ?? 0) + count,
          time: (track?.time ?? 0) + time,
          days: (track?.days ?? new Set()).add(_id.day.getTime()),
          lastPlayedAt,
        });
      }
      return stats;
    }),
    plays,
    playedSongs: lazy(async () => {
      const playsByTrack = await plays();
      const songs = new Map<string, PlayCount>();
      const tracks = await getSongs({ id: { $in: [...playsByTrack.keys()] } });
      for (const { id, song } of tracks) {
        const track = playsByTrack.get(id)!;
        const other = songs.get(song);
        songs.set(song, {
          plays: track.plays + (other?.plays ?? 0),
          time: track.time + (other?.time ?? 0),
          lastPlayedAt:
            other && other.lastPlayedAt > track.lastPlayedAt
              ? other.lastPlayedAt
              : track.lastPlayedAt,
        });
      }
      return songs;
    }),
  };
}

/**
 * All IDs under which the catalogue knows the artists. Plays from imported
 * files can have a local ID instead of the one at Spotify.
 */
export async function getIdsByArtistName(names: string[]) {
  const artists = await ArtistModel.find(
    { name: { $in: names } },
    { _id: 0, id: 1, name: 1 },
  ).lean();
  const ids = new Map<string, string[]>();
  for (const { id, name } of artists) {
    const key = simplify(name);
    ids.set(key, [...(ids.get(key) ?? []), id]);
  }
  return ids;
}
