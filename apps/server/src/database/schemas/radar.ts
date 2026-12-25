import { Schema, Types } from "mongoose";

import { SpotifyImage } from "./types";

export type EventStatus = "scheduled" | "postponed" | "cancelled";
export type ArtistRole = "main" | "support";

/** One artist of the line-up of an event. */
export interface EventArtist {
  /** ID of the artist at JamBase. */
  jamBaseId: string;
  name: string;
  /** The name without accents, case and punctuation. */
  key: string;
  role: ArtistRole;
}

/** What JamBase says about a concert or a festival. */
export interface EventDetails {
  /** ID of the event at JamBase. */
  key: string;
  url: string;
  title: string;
  /** Local date at the venue, for example "2027-03-20". */
  day: string;
  /** The same as `day` for an event of one day. */
  lastDay: string;
  /** Local time at the venue, for example "20:00". */
  time?: string;
  timeZone?: string;
  festival: boolean;
  venue?: string;
  city?: string;
  latitude: number;
  longitude: number;
  artists: EventArtist[];
  status: EventStatus;
  /** Where to buy tickets, at the first seller and not at a reseller. */
  tickets?: { seller: string; url: string };
}

export interface EventChange {
  at: Date;
  field: "date" | "time" | "venue" | "status";
  from?: string;
  to?: string;
}

/** A concert or a festival. */
export interface RadarConcert extends EventDetails {
  _id: Types.ObjectId;
  /** JamBase removed the event. It is only kept for users who marked it. */
  goneAt?: Date;
  /** Newest last. */
  changes: EventChange[];
  firstSeenAt: Date;
  /** The last time that a search returned the event. */
  seenAt: Date;
  updatedAt: Date;
}

export const RadarConcertSchema = new Schema<RadarConcert>({
  key: { type: String, required: true, unique: true },
  url: { type: String, required: true },
  title: { type: String, required: true },
  day: { type: String, required: true },
  lastDay: { type: String, required: true, index: true },
  time: String,
  timeZone: String,
  festival: { type: Boolean, default: false },
  venue: String,
  city: String,
  latitude: { type: Number, required: true },
  longitude: { type: Number, required: true },
  artists: [
    new Schema<EventArtist>(
      { jamBaseId: String, name: String, key: String, role: String },
      { _id: false },
    ),
  ],
  status: { type: String, required: true },
  tickets: new Schema({ seller: String, url: String }, { _id: false }),
  goneAt: Date,
  changes: [
    new Schema<EventChange>(
      { at: Date, field: String, from: String, to: String },
      { _id: false },
    ),
  ],
  firstSeenAt: { type: Date, required: true },
  seenAt: { type: Date, required: true },
  updatedAt: { type: Date, required: true },
});

/** A search for events around one place, and whether it worked. */
export interface RadarSearch {
  /** Kind, place and radius. Users with the same key share the search. */
  key: string;
  attemptedAt: Date;
  succeededAt?: Date;
  /** The last time that all events were read, and not only the changes. */
  completedAt?: Date;
  /** First failure since the last success. */
  failingSince?: Date;
  error?: string;
}

export const RadarSearchSchema = new Schema<RadarSearch>({
  key: { type: String, required: true, unique: true },
  attemptedAt: { type: Date, required: true },
  succeededAt: Date,
  completedAt: Date,
  failingSince: Date,
  error: String,
});

/** Requests to JamBase on one day, because each one above the limit costs. */
export interface JamBaseUsage {
  /** For example "2027-03-20", in UTC. */
  day: string;
  requests: number;
}

export const JamBaseUsageSchema = new Schema<JamBaseUsage>({
  day: { type: String, required: true, unique: true },
  requests: { type: Number, default: 0 },
});

/** The IDs of an artist in other databases, and the state of its releases. */
export interface RadarIdentity {
  artistId: string;
  name: string;
  /** Null: JamBase does not know the Spotify ID. */
  jamBaseId?: string | null;
  jamBaseCheckedAt?: Date;
  deezerId?: string;
  image?: string;
  /**
   * Other artists on Deezer with the same name and a relevant number of
   * fans. Then the name alone does not say who plays a concert.
   */
  namesakes?: number;
  /** When the ID at Deezer was looked up. */
  checkedAt?: Date;
  /** The last lookup failed. The next one does not start before this time. */
  retryAt?: Date;
  releasesCheckedAt?: Date;
}

export const RadarIdentitySchema = new Schema<RadarIdentity>({
  artistId: { type: String, required: true, unique: true },
  name: { type: String, required: true },
  jamBaseId: String,
  jamBaseCheckedAt: Date,
  deezerId: String,
  image: String,
  namesakes: Number,
  checkedAt: Date,
  retryAt: Date,
  releasesCheckedAt: Date,
});

export const ARTIST_CHOICES = ["pinned", "muted"] as const;
export type ArtistChoice = (typeof ARTIST_CHOICES)[number];

/** How strongly a user is interested in an artist. */
export interface RadarArtist {
  owner: Types.ObjectId;
  /** Real Spotify ID if there is one. */
  artistId: string;
  /** All IDs of the artist, also local ones. */
  artistIds: string[];
  name: string;
  key: string;
  score: number;
  listenedMs: number;
  likedSongs: number;
  savedAlbums: number;
  followed: boolean;
  /** Not set: the score decides. */
  choice?: ArtistChoice;
}

export const RadarArtistSchema = new Schema<RadarArtist>({
  owner: { type: Schema.Types.ObjectId, ref: "User", required: true },
  artistId: { type: String, required: true },
  artistIds: { type: [String], required: true },
  name: { type: String, required: true },
  key: { type: String, required: true },
  score: { type: Number, required: true },
  listenedMs: { type: Number, default: 0 },
  likedSongs: { type: Number, default: 0 },
  savedAlbums: { type: Number, default: 0 },
  followed: { type: Boolean, default: false },
  choice: { type: String, enum: ARTIST_CHOICES },
});

RadarArtistSchema.index({ owner: 1, artistId: 1 }, { unique: true });
RadarArtistSchema.index({ owner: 1, artistIds: 1 });

export interface ReleaseArtist {
  deezerId: string;
  name: string;
}

export const RELEASE_TYPES = ["album", "ep", "single", "compilation"] as const;
export type ReleaseType = (typeof RELEASE_TYPES)[number];

/** The same release at Spotify. */
export interface SpotifyRelease {
  albumId: string;
  images: SpotifyImage[];
  totalTracks: number;
}

/** A new or announced release, from Deezer. */
export interface RadarRelease {
  _id: Types.ObjectId;
  deezerId: string;
  title: string;
  type: ReleaseType;
  /** For example "2027-01-15". Can be in the future. */
  releaseDate: string;
  cover?: string;
  url: string;
  explicit: boolean;
  tracks?: number;
  /** The artists of the release. */
  artists: ReleaseArtist[];
  /** Artists who are only guests on it. */
  guests: ReleaseArtist[];
  spotify?: SpotifyRelease;
  spotifyCheckedAt?: Date;
  spotifyChecks: number;
  /** At Spotify, it belongs to somebody else with the name of the artist. */
  isByNamesake?: boolean;
  firstSeenAt: Date;
}

const releaseArtistSchema = new Schema<ReleaseArtist>(
  { deezerId: String, name: String },
  { _id: false },
);

export const RadarReleaseSchema = new Schema<RadarRelease>({
  deezerId: { type: String, required: true, unique: true },
  title: { type: String, required: true },
  type: { type: String, enum: RELEASE_TYPES, required: true },
  releaseDate: { type: String, required: true, index: true },
  cover: String,
  url: { type: String, required: true },
  explicit: { type: Boolean, default: false },
  tracks: Number,
  artists: [releaseArtistSchema],
  guests: [releaseArtistSchema],
  spotify: new Schema<SpotifyRelease>(
    { albumId: String, images: [Object], totalTracks: Number },
    { _id: false },
  ),
  spotifyCheckedAt: Date,
  spotifyChecks: { type: Number, default: 0 },
  isByNamesake: Boolean,
  firstSeenAt: { type: Date, required: true },
});

export const EVENT_MARKS = ["interested", "going", "hidden"] as const;
export type EventMark = (typeof EVENT_MARKS)[number];

/** What a user decided about an event, or that a release was seen. */
export interface RadarMark {
  owner: Types.ObjectId;
  target: Types.ObjectId;
  mark: EventMark | "seen";
  createdAt: Date;
}

export const RadarMarkSchema = new Schema<RadarMark>({
  owner: { type: Schema.Types.ObjectId, ref: "User", required: true },
  target: { type: Schema.Types.ObjectId, required: true },
  mark: { type: String, enum: [...EVENT_MARKS, "seen"], required: true },
  createdAt: { type: Date, required: true },
});

RadarMarkSchema.index({ owner: 1, target: 1 }, { unique: true });

export interface RadarSimilarArtist {
  name: string;
  key: string;
  /** The user's artists that it is similar to, best first. */
  similarTo: string[];
  score: number;
}

/** What the radar works out for a user once a day. */
export interface RadarProfile {
  owner: Types.ObjectId;
  updatedAt?: Date;
  similar: RadarSimilarArtist[];
  /** Genres with a large share of the listening time. */
  genres: { genre: string; label: string; share: number }[];
  /** Events that the user was told about. Not set before the first time. */
  announced?: Types.ObjectId[];
  /** Secret part of the address of the calendar feed. */
  calendarToken?: string;
}

export const RadarProfileSchema = new Schema<RadarProfile>({
  owner: {
    type: Schema.Types.ObjectId,
    ref: "User",
    required: true,
    unique: true,
  },
  updatedAt: Date,
  similar: [
    new Schema<RadarSimilarArtist>(
      { name: String, key: String, similarTo: [String], score: Number },
      { _id: false },
    ),
  ],
  genres: [
    new Schema({ genre: String, label: String, share: Number }, { _id: false }),
  ],
  announced: { type: [Schema.Types.ObjectId], default: undefined },
  calendarToken: { type: String },
});

RadarProfileSchema.index(
  { calendarToken: 1 },
  {
    unique: true,
    partialFilterExpression: { calendarToken: { $exists: true } },
  },
);
