import { Schema } from "mongoose";

import { SpotifyArtist } from "./artist";
import { Track } from "./track";
import { SpotifyImage } from "./types";

export interface Album {
  album_type: string;
  artists: string[];
  copyrights: any[];
  external_urls: any;
  genres: string[];
  href: string;
  id: string;
  images: SpotifyImage[];
  name: string;
  release_date: string;
  release_date_precision: string;
  /** Only albums that were seen since this field exists have it. */
  total_tracks?: number;
  type: string;
  uri: string;
  /** Known only by name, with a local ID, see src/spotify/localIds.ts. */
  provisional?: boolean;
  /** When the metadata job last looked for a cover. */
  imagesCheckedAt?: Date;
}

export type SpotifyAlbum = Omit<Album, "artists"> & {
  artists: SpotifyArtist[];
  tracks?: Track[];
};

export const AlbumSchema = new Schema<Album>(
  {
    album_type: String,
    artists: { type: [String], index: true },
    copyrights: [Object],
    external_urls: Object,
    genres: [String],
    href: String,
    id: { type: String, unique: true },
    images: [Object],
    name: String,
    release_date: String,
    release_date_precision: String,
    total_tracks: Number,
    type: String,
    uri: String,
    provisional: { type: Boolean, index: { sparse: true } },
    imagesCheckedAt: Date,
  },
  { toJSON: { virtuals: true }, toObject: { virtuals: true } },
);

AlbumSchema.virtual("full_artists", {
  ref: "Artist",
  localField: "artists",
  foreignField: "id",
  justOne: false,
});
