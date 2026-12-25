import { Schema, Types } from "mongoose";

/**
 * How liked songs go into a playlist of the user: not at all, as a
 * suggestion, or on their own.
 */
export const SORTING_MODES = ["off", "suggest", "auto"] as const;
export type SortingMode = (typeof SORTING_MODES)[number];

/** Whether the app can tell what belongs into a playlist. */
export const LEARNING_STATUSES = ["ready", "few-songs", "mixed"] as const;
export type LearningStatus = (typeof LEARNING_STATUSES)[number];

/** Tests with hidden songs, for one confidence threshold. */
export interface SortingAccuracy {
  threshold: number;
  /** How often the playlist was suggested for a hidden song. */
  suggested: number;
  /** How often that was right. */
  right: number;
  /** Hidden songs of this playlist. */
  hidden: number;
}

/** What the app learned about one playlist of the user. */
export interface SortingPlaylist {
  owner: Types.ObjectId;
  playlistId: string;
  /** Unset until the user chooses: then the default mode applies. */
  mode?: SortingMode;
  status: LearningStatus;
  songs: number;
  lastAddedAt?: Date;
  accuracy: SortingAccuracy[];
  /** Shares from 0 to 1, biggest first. */
  genres: { genre: string; share: number }[];
  artists: { artistId: string; songs: number }[];
  years: { year: number; songs: number }[];
  /** Genres that the name mentions. */
  nameGenres: string[];
  /** Songs that fit best and worst, from the tests. */
  typical: string[];
  unusual: string[];
  learnedAt: Date;
}

export const SortingPlaylistSchema = new Schema<SortingPlaylist>({
  owner: { type: Schema.Types.ObjectId, ref: "User", required: true },
  playlistId: { type: String, required: true },
  mode: { type: String, enum: SORTING_MODES },
  status: { type: String, enum: LEARNING_STATUSES, required: true },
  songs: { type: Number, default: 0 },
  lastAddedAt: Date,
  accuracy: [
    new Schema<SortingAccuracy>(
      { threshold: Number, suggested: Number, right: Number, hidden: Number },
      { _id: false },
    ),
  ],
  genres: [new Schema({ genre: String, share: Number }, { _id: false })],
  artists: [new Schema({ artistId: String, songs: Number }, { _id: false })],
  years: [new Schema({ year: Number, songs: Number }, { _id: false })],
  nameGenres: [String],
  typical: [String],
  unusual: [String],
  learnedAt: { type: Date, required: true },
});

SortingPlaylistSchema.index({ owner: 1, playlistId: 1 }, { unique: true });

export interface SortingTarget {
  playlistId: string;
  /** From 0 to 1. */
  confidence: number;
  /** Why, in short sentences. */
  reasons: string[];
}

/** Where one liked song could go. */
export interface SortingSuggestion {
  owner: Types.ObjectId;
  trackId: string;
  /** Best first. Empty when no playlist fits. */
  targets: SortingTarget[];
  /** Highest confidence, for sorting. */
  confidence: number;
  /**
   * "done" after the user or the app added the song, "dismissed" after the
   * user said no. Both are final: the song does not come back.
   */
  status: "open" | "done" | "dismissed";
  /** Liked after the app started to watch, or found in the old likes. */
  origin: "new" | "backlog";
  likedAt: Date;
  decidedAt?: Date;
}

export const SortingSuggestionSchema = new Schema<SortingSuggestion>({
  owner: { type: Schema.Types.ObjectId, ref: "User", required: true },
  trackId: { type: String, required: true },
  targets: [
    new Schema<SortingTarget>(
      { playlistId: String, confidence: Number, reasons: [String] },
      { _id: false },
    ),
  ],
  confidence: { type: Number, default: 0 },
  status: {
    type: String,
    enum: ["open", "done", "dismissed"],
    default: "open",
  },
  origin: { type: String, enum: ["new", "backlog"], required: true },
  likedAt: { type: Date, required: true },
  decidedAt: Date,
});

SortingSuggestionSchema.index({ owner: 1, trackId: 1 }, { unique: true });
SortingSuggestionSchema.index({ owner: 1, status: 1, confidence: -1 });

export const SMART_PLAYLIST_KINDS = ["mix", "genre", "rules"] as const;
export type SmartPlaylistKind = (typeof SMART_PLAYLIST_KINDS)[number];

export interface SmartPlaylistSong {
  id: string;
  /** Why the song is in the playlist. */
  reason: string;
}

/** A playlist that this app makes and keeps up to date. */
export interface SmartPlaylist {
  _id: Types.ObjectId;
  owner: Types.ObjectId;
  kind: SmartPlaylistKind;
  name: string;
  /** What belongs into the playlist, see features/playlists/definitions.ts. */
  definition: Record<string, unknown>;
  /** Also look for songs that the user does not know. */
  discover?: boolean;
  /** Refresh once a day. */
  autoUpdate: boolean;
  /** The songs of the last refresh, in order. */
  songs: SmartPlaylistSong[];
  /** The playlist in Spotify. Unset until it is saved there. */
  spotifyId?: string;
  /**
   * The songs that the app put into the Spotify playlist. A refresh removes
   * only these: songs that the user added by hand stay.
   */
  managed: string[];
  /**
   * What a refresh is about to change in Spotify. After a crash, the next
   * refresh must not take these changes for changes of the user.
   */
  pending?: { add: string[]; remove: string[] };
  /** Songs that the user removed in Spotify. They never come back. */
  excluded: string[];
  /** The user deleted the playlist in Spotify. The app leaves it deleted. */
  detachedAt?: Date;
  refreshedAt?: Date;
  lastChange?: { added: number; removed: number };
  lastError?: string;
  createdAt: Date;
}

export const SmartPlaylistSchema = new Schema<SmartPlaylist>(
  {
    owner: { type: Schema.Types.ObjectId, ref: "User", required: true },
    kind: { type: String, enum: SMART_PLAYLIST_KINDS, required: true },
    name: { type: String, required: true },
    definition: { type: Schema.Types.Mixed, required: true },
    discover: Boolean,
    autoUpdate: { type: Boolean, default: true },
    songs: [new Schema({ id: String, reason: String }, { _id: false })],
    spotifyId: String,
    managed: [String],
    pending: {
      type: new Schema(
        { add: [String], remove: [String] },
        // Nothing calls the `remove` method of this part of a document.
        { _id: false, suppressReservedKeysWarning: true },
      ),
    },
    excluded: [String],
    detachedAt: Date,
    refreshedAt: Date,
    lastChange: { added: Number, removed: Number },
    lastError: String,
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

SmartPlaylistSchema.index({ owner: 1, createdAt: -1 });

/** A popular track of an artist, and its ID at Spotify. */
export interface PopularTrack {
  title: string;
  isrc: string;
  /** Unset until it was looked up, null when Spotify does not have it. */
  trackId?: string | null;
}

/** Popular tracks of artists that the user may not know. */
export interface PopularTracks {
  deezerId: string;
  tracks: PopularTrack[];
  checkedAt: Date;
}

export const PopularTracksSchema = new Schema<PopularTracks>({
  deezerId: { type: String, required: true, unique: true },
  tracks: [
    new Schema<PopularTrack>(
      { title: String, isrc: String, trackId: String },
      { _id: false },
    ),
  ],
  checkedAt: { type: Date, required: true },
});
