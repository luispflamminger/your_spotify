import { Schema, Types } from "mongoose";

export interface Infos {
  owner: Types.ObjectId;
  id: string;
  albumId: string;
  primaryArtistId: string;
  artistIds: string[];
  durationMs: number;
  played_at: Date;
  blacklistedBy?: "artist";
  // Set only if the song or album has other IDs and this one is not the main
  // one, see features/duplicates. Statistics count the main ID.
  songId?: string;
  releaseId?: string;
  // How the play happened. Only the extended streaming history has these
  // values, so each statistic that uses them must handle plays without them.
  /** Real listening time. `durationMs` is the length of the track. */
  msPlayed?: number;
  skipped?: boolean;
  shuffle?: boolean;
  offline?: boolean;
  platform?: PlayPlatform;
  /** ISO 3166-1 alpha-2 code. */
  country?: string;
  reasonStart?: string;
  reasonEnd?: string;
}

/** The kind of device, reduced from Spotify's free text. */
export const PLAY_PLATFORMS = [
  "ios",
  "android",
  "windows",
  "mac",
  "linux",
  "web",
  "tv",
  "speaker",
  "car",
  "console",
  "other",
] as const;
export type PlayPlatform = (typeof PLAY_PLATFORMS)[number];

export const InfosSchema = new Schema<Infos>(
  {
    owner: { type: Schema.Types.ObjectId, ref: "User" },

    id: { type: String, index: true },
    albumId: { type: String, index: true },
    primaryArtistId: { type: String, index: true },
    artistIds: [{ type: String }],

    durationMs: { type: Number },

    played_at: { type: Date, index: true },
    blacklistedBy: {
      type: [String],
      enum: ["artist"],
      required: false,
      default: undefined,
    },
    songId: String,
    releaseId: String,
    msPlayed: Number,
    skipped: Boolean,
    shuffle: Boolean,
    offline: Boolean,
    platform: { type: String, enum: PLAY_PLATFORMS },
    country: String,
    reasonStart: String,
    reasonEnd: String,
  },
  { toJSON: { virtuals: true }, toObject: { virtuals: true } },
);

// All plays of a user in a time range.
InfosSchema.index({ owner: 1, played_at: 1 });
// Finds the plays of a track around a time, to detect duplicates.
InfosSchema.index({ owner: 1, id: 1, played_at: 1 });

// Finds all IDs of a song or album. Most plays have no main ID.
InfosSchema.index({ songId: 1 }, { sparse: true });
InfosSchema.index({ releaseId: 1 }, { sparse: true });

InfosSchema.virtual("track", {
  ref: "Track",
  localField: "id",
  foreignField: "id",
  justOne: true,
});

InfosSchema.virtual("album", {
  ref: "Album",
  localField: "albumId",
  foreignField: "id",
  justOne: true,
});

InfosSchema.virtual("artist", {
  ref: "Artist",
  localField: "primaryArtistId",
  foreignField: "id",
  justOne: true,
});
