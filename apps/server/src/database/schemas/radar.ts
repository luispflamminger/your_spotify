import { Schema, Types } from "mongoose";

import { SpotifyImage } from "./types";

/** The places that concerts come from, see features/radar/sources. */
export const CONCERT_PROVIDERS = [
  "privatclub",
  "landstreicher",
  "trinity",
  "ticketmaster",
  "musicbrainz",
] as const;
export type ConcertProvider = (typeof CONCERT_PROVIDERS)[number];

export type EventStatus = "scheduled" | "postponed" | "cancelled";
export type TicketStatus = "available" | "limited" | "sold-out";
export type ArtistRole = "main" | "support";

/** An act that a source names, with IDs if the source has them. */
export interface ListedArtist {
  name: string;
  role: ArtistRole;
  mbid?: string;
}

/** One artist of the line-up of an event. */
export interface EventArtist extends ListedArtist {
  /** The name without accents, case and punctuation. */
  key: string;
  /**
   * The name is one part of a title like "A & B", which can also be the name
   * of a duo that has nothing to do with an artist called "A".
   */
  partOfTitle?: boolean;
}

export interface EventPrice {
  amount: number;
  /** ISO 4217 code. */
  currency: string;
}

/** An event as one source describes it. */
export interface EventListing {
  provider: ConcertProvider;
  /** Identifies the event at the source. */
  key: string;
  url: string;
  title: string;
  /** Local date at the venue, for example "2027-03-20". */
  day: string;
  /** Last day of an event that is longer than one day. */
  endDay?: string;
  /** Local time at the venue, for example "20:00". */
  time?: string;
  timeZone?: string;
  festival?: boolean;
  venue?: string;
  city?: string;
  latitude?: number;
  longitude?: number;
  /** Only when the source names the artists apart from the title. */
  artists?: ListedArtist[];
  status: EventStatus;
  tickets?: TicketStatus;
  price?: EventPrice;
  /** When the date or the status at the source changed last. */
  changedAt: Date;
  /** The source works, but does not show the event any more. */
  goneAt?: Date;
}

export interface EventChange {
  at: Date;
  field: "date" | "time" | "venue" | "status" | "tickets";
  from?: string;
  to?: string;
}

/** A concert or festival, merged from the listings of all sources. */
export interface RadarEvent {
  _id: Types.ObjectId;
  title: string;
  day: string;
  /** `endDay`, or `day` for an event of one day. */
  lastDay: string;
  time?: string;
  timeZone?: string;
  festival: boolean;
  venue?: string;
  city?: string;
  latitude?: number;
  longitude?: number;
  artists: EventArtist[];
  status: EventStatus;
  tickets?: TicketStatus;
  price?: EventPrice;
  /** No source shows the event any more. */
  goneAt?: Date;
  listings: EventListing[];
  /** Newest last. */
  changes: EventChange[];
  firstSeenAt: Date;
  updatedAt: Date;
}

const priceSchema = new Schema<EventPrice>(
  { amount: Number, currency: String },
  { _id: false },
);

const listingSchema = new Schema<EventListing>(
  {
    provider: { type: String, enum: CONCERT_PROVIDERS, required: true },
    key: { type: String, required: true },
    url: { type: String, required: true },
    title: { type: String, required: true },
    day: { type: String, required: true },
    endDay: String,
    time: String,
    timeZone: String,
    festival: Boolean,
    venue: String,
    city: String,
    latitude: Number,
    longitude: Number,
    artists: {
      type: [
        new Schema<ListedArtist>(
          { name: String, role: String, mbid: String },
          { _id: false },
        ),
      ],
      default: undefined,
    },
    status: { type: String, required: true },
    tickets: String,
    price: priceSchema,
    changedAt: { type: Date, required: true },
    goneAt: Date,
  },
  { _id: false },
);

export const RadarEventSchema = new Schema<RadarEvent>({
  title: { type: String, required: true },
  day: { type: String, required: true },
  lastDay: { type: String, required: true, index: true },
  time: String,
  timeZone: String,
  festival: { type: Boolean, default: false },
  venue: String,
  city: String,
  latitude: Number,
  longitude: Number,
  artists: [
    new Schema<EventArtist>(
      {
        name: String,
        key: String,
        role: String,
        mbid: String,
        partOfTitle: Boolean,
      },
      { _id: false },
    ),
  ],
  status: { type: String, required: true },
  tickets: String,
  price: priceSchema,
  goneAt: Date,
  listings: [listingSchema],
  changes: [
    new Schema<EventChange>(
      { at: Date, field: String, from: String, to: String },
      { _id: false },
    ),
  ],
  firstSeenAt: { type: Date, required: true },
  updatedAt: { type: Date, required: true },
});

/** When a source was read, and whether that worked. */
export interface RadarSourceState {
  /** ID of the source, with the place for sources that need one. */
  key: string;
  attemptedAt: Date;
  succeededAt?: Date;
  /** First failure since the last success. */
  failingSince?: Date;
  error?: string;
  /** Events in the last successful answer. */
  events?: number;
}

export const RadarSourceStateSchema = new Schema<RadarSourceState>({
  key: { type: String, required: true, unique: true },
  attemptedAt: { type: Date, required: true },
  succeededAt: Date,
  failingSince: Date,
  error: String,
  events: Number,
});

/** Position of a venue from MusicBrainz. It does not change, so it is kept. */
export interface RadarVenue {
  mbid: string;
  latitude?: number;
  longitude?: number;
  city?: string;
}

export const RadarVenueSchema = new Schema<RadarVenue>({
  mbid: { type: String, required: true, unique: true },
  latitude: Number,
  longitude: Number,
  city: String,
});

/** The IDs of an artist in open databases, and the state of its releases. */
export interface RadarIdentity {
  artistId: string;
  name: string;
  mbid?: string;
  deezerId?: string;
  image?: string;
  /**
   * Other artists on Deezer with the same name and a relevant number of
   * fans. Then the name alone does not say who plays a concert.
   */
  namesakes?: number;
  /** When the IDs were looked up. */
  checkedAt?: Date;
  /** The last lookup failed. The next one does not start before this time. */
  retryAt?: Date;
  releasesCheckedAt?: Date;
}

export const RadarIdentitySchema = new Schema<RadarIdentity>({
  artistId: { type: String, required: true, unique: true },
  name: { type: String, required: true },
  mbid: String,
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
  mbid?: string;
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
      {
        name: String,
        key: String,
        mbid: String,
        similarTo: [String],
        score: Number,
      },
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
