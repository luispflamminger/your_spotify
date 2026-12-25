import { get } from "./api";

/** How much of the stored music has the data of Spotify. */
export interface MetadataStatus {
  /** Plays of the user, and how many of them have real data. */
  plays: {
    total: number;
    complete: number;
    withAlbum: number;
    withArtist: number;
  };
  tracks: {
    total: number;
    provisional: number;
    /** Provisional tracks that Spotify does not know any more. */
    unavailable: number;
  };
  albums: { total: number; provisional: number; withoutImage: number };
  artists: { total: number; provisional: number; withoutImage: number };
  lookups: { lastDay: number; perDay: number };
  quotaBlockedUntil: string | null;
}

export const metadataApi = {
  status: () => get<MetadataStatus>("/import/metadata-status"),
};
