import { Schema } from "mongoose";

import { SpotifyImage } from "./types";

export interface Artist {
  external_urls: any;
  genres: string[];
  href: string;
  id: string;
  images: SpotifyImage[];
  name: string;
  type: string;
  uri: string;
  /** Known only by name, with a local ID, see src/spotify/localIds.ts. */
  provisional?: boolean;
  /** When the metadata job last looked for a picture. */
  imagesCheckedAt?: Date;
}

/** Spotify no longer gives genres. */
export type SpotifyArtist = Omit<Artist, "genres"> & { genres?: string[] };

export const ArtistSchema = new Schema<Artist>(
  {
    external_urls: Object,
    genres: [String],
    href: String,
    id: { type: String, unique: true },
    images: [Object],
    name: String,
    type: String,
    uri: String,
    provisional: { type: Boolean, index: { sparse: true } },
    imagesCheckedAt: Date,
  },
  { toJSON: { virtuals: true }, toObject: { virtuals: true } },
);
