import { Schema, Types } from "mongoose";

export const LIBRARY_KINDS = ["track", "album", "artist"] as const;
/** Liked song, saved album or followed artist. */
export type LibraryKind = (typeof LIBRARY_KINDS)[number];

/**
 * One liked song, saved album or followed artist: a local copy of an entry
 * in the user's Spotify library. The names and pictures are in the catalogue
 * collections (tracks, albums, artists) under the same ID.
 */
export interface LibraryItem {
  _id: Types.ObjectId;
  owner: Types.ObjectId;
  kind: LibraryKind;
  id: string;
  /**
   * When the user added the item. Spotify gives no date for followed
   * artists, so the artists of the first import have none, and later ones
   * get the date of the sync that found them.
   */
  addedAt?: Date;
  /** When this app first saw the item, since it was last added. */
  firstSeenAt: Date;
  /**
   * When this app saw that the item is gone. The entry stays, because a
   * removal is a decision of the user: no rule may add the item again.
   */
  removedAt?: Date;
  /** False until the handlers of `onNewLikedTracks` have seen the song. */
  announced: boolean;
}

export const LibraryItemSchema = new Schema<LibraryItem>({
  owner: { type: Schema.Types.ObjectId, ref: "User", required: true },
  kind: { type: String, enum: LIBRARY_KINDS, required: true },
  id: { type: String, required: true },
  addedAt: Date,
  firstSeenAt: { type: Date, required: true },
  removedAt: Date,
  announced: { type: Boolean, default: true },
});

LibraryItemSchema.index({ owner: 1, kind: 1, id: 1 }, { unique: true });
LibraryItemSchema.index({ owner: 1, kind: 1, removedAt: 1, addedAt: -1 });

export interface LibraryPlaylistItem {
  /** Track ID. Local files and podcast episodes are left out. */
  id: string;
  addedAt?: Date;
}

/** A playlist in the user's library. */
export interface LibraryPlaylist {
  _id: Types.ObjectId;
  owner: Types.ObjectId;
  id: string;
  name: string;
  description?: string;
  image?: string;
  /** Spotify user who created the playlist. */
  creatorId: string;
  creatorName?: string;
  /** The user created the playlist. */
  own: boolean;
  collaborative: boolean;
  public: boolean;
  /** Changes with each change of the playlist. */
  snapshotId: string;
  /** Number of entries, with local files and podcast episodes. */
  total: number;
  /** Position in the user's list of playlists. */
  position: number;
  /**
   * The tracks in playlist order. Spotify gives them only for the user's own
   * and collaborative playlists, so other playlists never have this field.
   */
  items?: LibraryPlaylistItem[];
  /** The snapshot that `items` was read from. */
  itemsSnapshotId?: string;
  firstSeenAt: Date;
  removedAt?: Date;
}

export const LibraryPlaylistSchema = new Schema<LibraryPlaylist>({
  owner: { type: Schema.Types.ObjectId, ref: "User", required: true },
  id: { type: String, required: true },
  name: { type: String, default: "" },
  description: String,
  image: String,
  creatorId: { type: String, required: true },
  creatorName: String,
  own: { type: Boolean, required: true },
  collaborative: { type: Boolean, default: false },
  public: { type: Boolean, default: false },
  snapshotId: { type: String, required: true },
  total: { type: Number, default: 0 },
  position: { type: Number, default: 0 },
  items: {
    type: [new Schema({ id: String, addedAt: Date }, { _id: false })],
    default: undefined,
  },
  itemsSnapshotId: String,
  firstSeenAt: { type: Date, required: true },
  removedAt: Date,
});

LibraryPlaylistSchema.index({ owner: 1, id: 1 }, { unique: true });

export const LIBRARY_LISTS = [
  "tracks",
  "albums",
  "artists",
  "playlists",
] as const;
export type LibraryList = (typeof LIBRARY_LISTS)[number];

export interface LibraryListState {
  /** Last successful read of the newest items. */
  syncedAt?: Date;
  /** Last successful read of the complete list. Unset before the first. */
  fullSyncedAt?: Date;
  /** Why the last read failed. Unset after a success. */
  error?: string;
}

/** Progress of the library sync of one user. */
export interface LibraryState {
  owner: Types.ObjectId;
  lists: Partial<Record<LibraryList, LibraryListState>>;
  /**
   * Spotify refused a request because the sign-in lacks a permission. Unset
   * after a request with that permission worked.
   */
  permissionDeniedAt?: Date;
}

const listStateSchema = new Schema<LibraryListState>(
  { syncedAt: Date, fullSyncedAt: Date, error: String },
  { _id: false },
);

export const LibraryStateSchema = new Schema<LibraryState>({
  owner: {
    type: Schema.Types.ObjectId,
    ref: "User",
    required: true,
    unique: true,
  },
  lists: {
    tracks: listStateSchema,
    albums: listStateSchema,
    artists: listStateSchema,
    playlists: listStateSchema,
  },
  permissionDeniedAt: Date,
});

/** A suggestion that the user does not want to see again. */
export interface LibraryDismissal {
  owner: Types.ObjectId;
  /** The rule or page that made the suggestion. */
  rule: string;
  key: string;
  createdAt: Date;
}

export const LibraryDismissalSchema = new Schema<LibraryDismissal>(
  {
    owner: { type: Schema.Types.ObjectId, ref: "User", required: true },
    rule: { type: String, required: true },
    key: { type: String, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

LibraryDismissalSchema.index({ owner: 1, rule: 1, key: 1 }, { unique: true });

/**
 * The suggestions of a rule that existed when it was set to automatic. The
 * rule leaves them to the user and acts only on newer ones.
 */
export interface LibraryBacklog {
  owner: Types.ObjectId;
  rule: string;
  keys: string[];
}

export const LibraryBacklogSchema = new Schema<LibraryBacklog>({
  owner: { type: Schema.Types.ObjectId, ref: "User", required: true },
  rule: { type: String, required: true },
  keys: { type: [String], default: [] },
});

LibraryBacklogSchema.index({ owner: 1, rule: 1 }, { unique: true });
