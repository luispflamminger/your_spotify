import { AlbumModel, TrackModel } from "../../database/Models";
import { SpotifyTrack } from "../../database/schemas/track";
import {
  upsertArtistsFromSpotify,
  upsertCatalogFromSpotifyTracks,
} from "../../spotify/catalog";
import { storeTrackAlbumArtist } from "../../spotify/dbTools";
import { SavedAlbum } from "../../tools/apis/spotifyApi";
import { uniqBy } from "../../tools/misc";

type LibraryAlbum = SavedAlbum["album"];

/**
 * Stores tracks and albums of the library, with their artists, in the
 * catalogue. All of the library sync goes through this function.
 */
export async function storeCatalog({
  tracks,
  albums = [],
}: {
  tracks: SpotifyTrack[];
  albums?: LibraryAlbum[];
}) {
  await upsertCatalogFromSpotifyTracks(tracks);
  // Only albums for which Spotify gave no track are missing now.
  await upsertArtistsFromSpotify(albums.flatMap((album) => album.artists));
  await storeTrackAlbumArtist({
    albums: albums.map((album) => ({
      ...album,
      artists: album.artists.map((artist) => artist.id),
      copyrights: [],
      genres: [],
    })),
  });

  // Entries that another part of the app stored lack these fields.
  const isrcs = tracks.flatMap(({ id, external_ids }) =>
    external_ids?.isrc ? [{ id, isrc: external_ids.isrc }] : [],
  );
  const totals = uniqBy(
    [...albums, ...tracks.map((track) => track.album)],
    (album) => album.id,
  ).flatMap(({ id, total_tracks }) =>
    total_tracks ? [{ id, total_tracks }] : [],
  );
  if (isrcs.length > 0) {
    await TrackModel.bulkWrite(
      isrcs.map(({ id, isrc }) => ({
        updateOne: { filter: { id, isrc: null }, update: { $set: { isrc } } },
      })),
      { ordered: false },
    );
  }
  if (totals.length > 0) {
    await AlbumModel.bulkWrite(
      totals.map(({ id, total_tracks }) => ({
        updateOne: {
          filter: { id, total_tracks: null },
          update: { $set: { total_tracks } },
        },
      })),
      { ordered: false },
    );
  }
}
