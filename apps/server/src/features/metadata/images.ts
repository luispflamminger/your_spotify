import { AlbumModel, ArtistModel, TrackModel } from "../../database/Models";
import { addAlbumCovers, addArtistPictures } from "../../spotify/artwork";
import { NOT_LOCAL_ID } from "../../spotify/localIds";
import { getListeningTimes } from "./priorities";

// An artist without a picture can get one later.
const CHECK_AGAIN_MS = 7 * 24 * 60 * 60 * 1000;

const withoutImage = () => ({
  "images.0": { $exists: false },
  $or: [
    { imagesCheckedAt: { $exists: false } },
    { imagesCheckedAt: { $lt: new Date(Date.now() - CHECK_AGAIN_MS) } },
  ],
});

/** The albums and artists without an image, those with most listening first. */
async function getMissingImages() {
  const [times, tracks, albumIds, artistIds] = await Promise.all([
    getListeningTimes(),
    TrackModel.find({}, { _id: 0, id: 1, album: 1, artists: 1 }).lean(),
    AlbumModel.distinct("id", withoutImage()),
    // Only the real ID of an artist leads to a picture.
    ArtistModel.distinct("id", { id: NOT_LOCAL_ID, ...withoutImage() }),
  ]);
  const albums = new Map(
    albumIds.map((id) => [id, { id, trackId: "", trackMs: -1, ms: 0 }]),
  );
  const artists = new Map(artistIds.map((id) => [id, { id, ms: 0 }]));
  for (const track of tracks) {
    const ms = times.get(track.id) ?? 0;
    const album = albums.get(track.album);
    if (album) {
      album.ms += ms;
      if (ms > album.trackMs) {
        album.trackMs = ms;
        album.trackId = track.id;
      }
    }
    const artist = artists.get(track.artists[0] ?? "");
    if (artist) {
      artist.ms += ms;
    }
  }
  return {
    albums: [...albums.values()]
      .filter((album) => album.trackId)
      .sort((a, b) => b.ms - a.ms),
    artists: [...artists.values()].sort((a, b) => b.ms - a.ms),
  };
}

/**
 * Adds missing pictures of artists and covers of albums. They come from
 * oEmbed, which does not use the quota but allows only one request per
 * second, so `maxArtists` and `maxAlbums` limit the time that this takes.
 */
export async function addMissingImages(maxArtists: number, maxAlbums: number) {
  const { albums, artists } = await getMissingImages();
  const pictures = await addArtistPictures(
    artists.slice(0, maxArtists).map((artist) => artist.id),
  );
  if (!pictures.complete) {
    return { pictures: pictures.added, covers: 0 };
  }
  const covers = await addAlbumCovers(albums.slice(0, maxAlbums));
  return { pictures: pictures.added, covers: covers.added };
}
