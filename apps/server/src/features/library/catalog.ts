import { AlbumModel, ArtistModel, TrackModel } from "../../database/Models";
import { SpotifyArtist } from "../../database/schemas/artist";
import { SpotifyTrack } from "../../database/schemas/track";
import { upsertCatalogFromSpotifyTracks } from "../../spotify/catalog";
import { storeTrackAlbumArtist } from "../../spotify/dbTools";
import { SavedAlbum } from "../../tools/apis/spotifyApi";
import { uniqBy } from "../../tools/misc";

type LibraryAlbum = SavedAlbum["album"];

/**
 * Stores artists as Spotify gave them. The artists inside a track have no
 * picture. The daily search for missing pictures adds one later: asking for
 * each artist here takes a second, and a new library has over a thousand.
 */
export async function storeArtists(artists: SpotifyArtist[]) {
  await storeTrackAlbumArtist({
    artists: artists.map((artist) => ({
      ...artist,
      images: artist.images ?? [],
      genres: [],
    })),
  });
  const withPicture = artists.filter((artist) => artist.images?.length > 0);
  if (withPicture.length > 0) {
    await ArtistModel.bulkWrite(
      withPicture.map(({ id, images }) => ({
        updateOne: {
          filter: { id, "images.0": { $exists: false } },
          update: { $set: { images } },
        },
      })),
      { ordered: false },
    );
  }
}

/**
 * Stores tracks and albums of the library, with their artists, in the
 * catalogue. All of the library sync goes through this function.
 */
export async function storeCatalog(
  userId: string,
  { tracks, albums = [] }: { tracks: SpotifyTrack[]; albums?: LibraryAlbum[] },
) {
  const allAlbums = uniqBy(
    [...albums, ...tracks.map((track) => track.album)],
    (album) => album.id,
  );
  await storeArtists(
    uniqBy(
      [...tracks, ...allAlbums].flatMap((item) => item.artists),
      (artist) => artist.id,
    ),
  );
  await storeTrackAlbumArtist({
    albums: albums.map((album) => ({
      ...album,
      artists: album.artists.map((artist) => artist.id),
      copyrights: [],
      genres: [],
    })),
  });
  await upsertCatalogFromSpotifyTracks(tracks);

  // Older entries of the catalogue lack these fields.
  const isrcs = tracks.flatMap(({ id, external_ids }) =>
    external_ids?.isrc ? [{ id, isrc: external_ids.isrc }] : [],
  );
  const totals = allAlbums.flatMap(({ id, total_tracks }) =>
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
