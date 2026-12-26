import { Album } from "../database/schemas/album";
import { Artist } from "../database/schemas/artist";
import {
  albumSearchUrl,
  artistSearchUrl,
  localAlbumId,
  localArtistId,
} from "./localIds";
import { UNKNOWN_ALBUM, UNKNOWN_ARTIST } from "./unknownNames";

// Artists and albums that are known only by name lack the fields that
// Spotify would give.

export const provisionalArtist = (id: string, name: string) =>
  ({
    id,
    name,
    type: "artist",
    genres: [],
    images: [],
    external_urls: { spotify: artistSearchUrl(name) },
    provisional: true,
  }) as unknown as Artist;

export const provisionalAlbum = (
  id: string,
  name: string,
  artistName: string,
  artistId: string,
) =>
  ({
    id,
    name,
    type: "album",
    artists: [artistId],
    genres: [],
    images: [],
    copyrights: [],
    external_urls: { spotify: albumSearchUrl(artistName, name) },
    provisional: true,
  }) as unknown as Album;

// For tracks without an artist or an album. The IDs are made from empty
// names, so that no real artist or album ever replaces them.

export const unknownArtist = provisionalArtist(
  localArtistId(""),
  UNKNOWN_ARTIST,
);

export const unknownAlbum = provisionalAlbum(
  localAlbumId("", ""),
  UNKNOWN_ALBUM,
  UNKNOWN_ARTIST,
  unknownArtist.id,
);
