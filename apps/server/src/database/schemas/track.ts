import { Schema } from "mongoose";

import { SpotifyAlbum } from "./album";
import { SpotifyArtist } from "./artist";

export interface Track {
  album: string;
  artists: string[];
  disc_number: number;
  duration_ms: number;
  explicit: boolean;
  external_urls: any;
  href: string;
  id: string;
  is_local: boolean;
  name: string;
  /** Spotify no longer gives it. */
  preview_url?: string;
  track_number: number;
  type: string;
  uri: string;
  /**
   * International code of the recording: the same on the single and on the
   * album. Only tracks that were seen in the user's library have it.
   */
  isrc?: string;
  /**
   * The track comes from the streaming history and waits for the data of
   * Spotify: `duration_ms` is estimated, `artists` has only the artist of the
   * album, and the fields that the history does not have are missing.
   */
  provisional?: boolean;
  /** When the metadata job asked Spotify for this track. */
  lookedUpAt?: Date;
}

export type SpotifyTrack = Omit<Track, "artists" | "album" | "isrc"> & {
  artists: SpotifyArtist[];
  album: SpotifyAlbum;
  external_ids?: { isrc?: string };
};

export interface RecentlyPlayedTrack {
  played_at: string;
  track: SpotifyTrack;
}

export const TrackSchema = new Schema<Track>(
  {
    album: { type: String, index: true }, // Id of the album
    artists: { type: [String], index: true }, // Ids of artists
    disc_number: Number,
    duration_ms: Number,
    explicit: Boolean,
    external_urls: Object,
    href: String,
    id: { type: String, unique: true },
    is_local: Boolean,
    name: String,
    preview_url: String,
    track_number: Number,
    type: String,
    uri: String,
    isrc: String,
    provisional: { type: Boolean, index: { sparse: true } },
    lookedUpAt: Date,
  },
  { toJSON: { virtuals: true }, toObject: { virtuals: true } },
);

TrackSchema.virtual("full_album", {
  ref: "Album",
  localField: "album",
  foreignField: "id",
  justOne: true,
});

TrackSchema.virtual("full_artists", {
  ref: "Artist",
  localField: "artists",
  foreignField: "id",
  justOne: false,
});
