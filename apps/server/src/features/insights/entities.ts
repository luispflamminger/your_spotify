import { AlbumModel, ArtistModel, TrackModel } from "../../database/Models";
import { SpotifyImage } from "../../database/schemas/types";
import { uniq } from "../../tools/misc";

export interface ArtistEntity {
  id: string;
  name: string;
  images: SpotifyImage[];
}

export interface SongEntity {
  id: string;
  name: string;
  /** Cover of the album. */
  images: SpotifyImage[];
  artistId: string;
  artistName: string;
}

export interface Entities {
  artists: Record<string, ArtistEntity>;
  songs: Record<string, SongEntity>;
}

const PROJECTION = { _id: 0, id: 1, name: 1, images: 1 };

const byId = <T extends { id: string }>(items: T[]): Record<string, T> =>
  Object.fromEntries(items.map((item) => [item.id, item]));

/**
 * Names and pictures for the IDs in a report. They are read for each request,
 * so a picture that was found later appears without a new report.
 */
export async function getEntities({
  artistIds = [],
  songIds = [],
}: {
  artistIds?: string[];
  songIds?: string[];
}): Promise<Entities> {
  const [artists, tracks] = await Promise.all([
    ArtistModel.find({ id: { $in: uniq(artistIds) } }, PROJECTION).lean<
      ArtistEntity[]
    >(),
    TrackModel.find(
      { id: { $in: uniq(songIds) } },
      { _id: 0, id: 1, name: 1, album: 1, artists: 1 },
    ).lean(),
  ]);
  const [albums, songArtists] = await Promise.all([
    AlbumModel.find(
      { id: { $in: uniq(tracks.map((track) => track.album)) } },
      { _id: 0, id: 1, images: 1 },
    ).lean(),
    ArtistModel.find(
      { id: { $in: uniq(tracks.map((track) => track.artists[0]!)) } },
      { _id: 0, id: 1, name: 1 },
    ).lean(),
  ]);
  const covers = new Map(albums.map((album) => [album.id, album.images]));
  const names = new Map(songArtists.map((artist) => [artist.id, artist.name]));
  return {
    artists: byId(artists),
    songs: byId(
      tracks.map((track) => ({
        id: track.id,
        name: track.name,
        images: covers.get(track.album) ?? [],
        artistId: track.artists[0] ?? "",
        artistName: names.get(track.artists[0]!) ?? "",
      })),
    ),
  };
}
