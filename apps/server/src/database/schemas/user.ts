import { Schema, Types } from "mongoose";

export type DarkModeType = "follow" | "dark" | "light";

export interface User {
  _id: Types.ObjectId;
  username: string;
  admin: boolean;
  spotifyId: string | null;
  expiresIn: number;
  accessToken: string | null;
  refreshToken: string | null;
  /** The last sign-in at Spotify. Unset if an older version stored it. */
  authorizedAt?: Date;
  /** Without `authorizedAt`: the sign-in was on this day or before it. */
  authorizedBefore?: Date;
  /** Spotify has ended the connection. A new sign-in removes this. */
  connectionLostAt?: Date;
  /** Permissions of the last Spotify sign-in. Empty for old sign-ins. */
  scopes: string[];
  lastTimestamp: number;
  /**
   * The IDs of all plays. Nothing reads it, and with 130k plays each change
   * of the user would rewrite megabytes, so it is no longer filled. The field
   * stays for the data that is there and for older versions.
   */
  tracks: Schema.Types.ObjectId[];
  settings: {
    historyLine: boolean;
    preferredStatsPeriod: string;
    nbElements: number;
    metricUsed: "number" | "duration";
    darkMode: DarkModeType;
    timezone: string | undefined;
    dateFormat: string;
    blacklistedArtists: string[];
  };
  lastImport: string | null;
  publicToken: string | null;
  firstListenedAt?: Date;
}

export const UserSchema = new Schema<User>(
  {
    username: { type: String, required: true },
    admin: { type: Boolean, default: false },
    spotifyId: { type: String, required: true, unique: true, index: true },
    expiresIn: { type: Number, default: 0 },
    accessToken: { type: String, default: null },
    refreshToken: { type: String, default: null },
    authorizedAt: Date,
    authorizedBefore: Date,
    connectionLostAt: Date,
    scopes: { type: [String], default: [] },
    lastTimestamp: { type: Number, default: 0 },
    tracks: {
      type: [Schema.Types.ObjectId],
      ref: "Infos",
      select: false,
      default: [],
    },
    settings: {
      historyLine: { type: Boolean, default: true },
      preferredStatsPeriod: { type: String, default: "day" },
      nbElements: { type: Number, default: 10 },
      metricUsed: {
        type: String,
        enum: ["number", "duration"],
        default: "number",
      },
      darkMode: {
        type: String,
        enum: ["follow", "dark", "light"],
        default: "follow",
      },
      blacklistedArtists: [{ type: String }],
      timezone: { type: String, default: undefined, required: false },
      dateFormat: { type: String, required: true },
    },
    lastImport: { type: String, default: null },
    publicToken: { type: String, default: null, index: true },
    firstListenedAt: { type: Date },
  },
  { toJSON: { virtuals: true }, toObject: { virtuals: true } },
);
