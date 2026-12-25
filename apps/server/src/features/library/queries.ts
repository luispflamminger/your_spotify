import { Types } from "mongoose";

import {
  AlbumModel,
  ArtistModel,
  LibraryItemModel,
  LibraryPlaylistModel,
  TrackModel,
} from "../../database/Models";
import { Album } from "../../database/schemas/album";
import { Artist } from "../../database/schemas/artist";
import {
  LibraryItem,
  LibraryKind,
  LibraryPlaylistItem,
} from "../../database/schemas/library";
import { Track } from "../../database/schemas/track";
import { HAS_NAME } from "../../spotify/unknownNames";

export interface ArtistName {
  id: string;
  name: string;
}

export interface AlbumInfo {
  id: string;
  name: string;
  /** "album", "single" or "compilation". */
  type: string;
  image?: string;
  /** Year, month or day, for example "1997-05". */
  releaseDate?: string;
  /** Unknown for albums that were stored before this field existed. */
  totalTracks?: number;
  artists: ArtistName[];
}

export interface TrackInfo {
  id: string;
  name: string;
  durationMs: number;
  isrc?: string;
  /** The primary artist is the first one. */
  artists: ArtistName[];
  album: AlbumInfo;
}

export interface LikedTrack extends TrackInfo {
  addedAt: Date;
}

export interface SavedAlbum extends AlbumInfo {
  addedAt: Date;
}

export interface FollowedArtist extends ArtistName {
  image?: string;
  /** Unknown for the artists of the first import. */
  addedAt?: Date;
}

export interface PlaylistWithItems {
  id: string;
  name: string;
  description?: string;
  image?: string;
  /** The user created the playlist. */
  own: boolean;
  /** The user may change the playlist: it is an own or a collaborative one. */
  editable: boolean;
  collaborative: boolean;
  public: boolean;
  creatorName?: string;
  snapshotId: string;
  /** Number of entries, with local files and podcast episodes. */
  total: number;
  /** Undefined when the tracks are not known, as for playlists of others. */
  items?: LibraryPlaylistItem[];
}

const ALBUM_FIELDS = {
  _id: 0,
  id: 1,
  name: 1,
  album_type: 1,
  images: 1,
  release_date: 1,
  total_tracks: 1,
  artists: 1,
} as const;

/** Spotify sorts images from large to small. Lists need the medium one. */
export const mediumImage = (images: { url: string }[] | undefined) =>
  (images?.[1] ?? images?.[0])?.url;

export async function getArtistImages(ids: string[]) {
  const artists = await ArtistModel.find(
    { id: { $in: ids } },
    { _id: 0, id: 1, images: 1 },
  ).lean<Pick<Artist, "id" | "images">[]>();
  return new Map(artists.map(({ id, images }) => [id, mediumImage(images)]));
}

/** The entries of one part of the library, newest first. */
export const getLibraryItems = (userId: string, kind: LibraryKind) =>
  LibraryItemModel.find({
    owner: new Types.ObjectId(userId),
    kind,
    removedAt: null,
  })
    .sort({ addedAt: -1, _id: 1 })
    .lean<LibraryItem[]>();

export async function getArtistNames(ids: Iterable<string>) {
  const artists = await ArtistModel.find(
    { id: { $in: [...new Set(ids)] } },
    { _id: 0, id: 1, name: 1 },
  ).lean<ArtistName[]>();
  return new Map(artists.map((artist) => [artist.id, artist]));
}

const namesOf = (ids: string[], names: Map<string, ArtistName>) =>
  ids.map((id) => names.get(id)).filter((artist) => artist !== undefined);

const toAlbumInfo = (
  album: Album,
  names: Map<string, ArtistName>,
): AlbumInfo => ({
  id: album.id,
  name: album.name,
  type: album.album_type,
  image: mediumImage(album.images),
  releaseDate: album.release_date,
  totalTracks: album.total_tracks,
  artists: namesOf(album.artists, names),
});

/** Albums of the catalogue by ID. IDs that are not stored are left out. */
export async function getAlbumInfos(ids: string[]) {
  const albums = await AlbumModel.find({ id: { $in: ids } }, ALBUM_FIELDS).lean<
    Album[]
  >();
  const names = await getArtistNames(albums.flatMap((album) => album.artists));
  return new Map(albums.map((album) => [album.id, toAlbumInfo(album, names)]));
}

/**
 * Tracks of the catalogue by ID. IDs that are not stored are left out, and
 * songs without a name, too: nobody can do anything with them in a list.
 */
export async function getTrackInfos(ids: string[]) {
  const tracks = await TrackModel.find(
    { id: { $in: ids }, name: HAS_NAME },
    { _id: 0, id: 1, name: 1, duration_ms: 1, isrc: 1, artists: 1, album: 1 },
  ).lean<Track[]>();
  const albums = await AlbumModel.find(
    { id: { $in: [...new Set(tracks.map((track) => track.album))] } },
    ALBUM_FIELDS,
  ).lean<Album[]>();
  const names = await getArtistNames(
    [...tracks, ...albums].flatMap((item) => item.artists),
  );
  const albumById = new Map(
    albums.map((album) => [album.id, toAlbumInfo(album, names)]),
  );
  const infos = new Map<string, TrackInfo>();
  for (const track of tracks) {
    const album = albumById.get(track.album);
    if (album) {
      infos.set(track.id, {
        id: track.id,
        name: track.name,
        durationMs: track.duration_ms,
        isrc: track.isrc,
        artists: namesOf(track.artists, names),
        album,
      });
    }
  }
  return infos;
}

/** The user's liked songs, newest first. */
export async function getLikedTracks(userId: string): Promise<LikedTrack[]> {
  const items = await getLibraryItems(userId, "track");
  const infos = await getTrackInfos(items.map((item) => item.id));
  return items.flatMap(({ id, addedAt, firstSeenAt }) => {
    const info = infos.get(id);
    return info ? [{ ...info, addedAt: addedAt ?? firstSeenAt }] : [];
  });
}

/** The user's saved albums, newest first. */
export async function getSavedAlbums(userId: string): Promise<SavedAlbum[]> {
  const items = await getLibraryItems(userId, "album");
  const infos = await getAlbumInfos(items.map((item) => item.id));
  return items.flatMap(({ id, addedAt, firstSeenAt }) => {
    const info = infos.get(id);
    return info ? [{ ...info, addedAt: addedAt ?? firstSeenAt }] : [];
  });
}

/** The artists that the user follows, sorted by name. */
export async function getFollowedArtists(
  userId: string,
): Promise<FollowedArtist[]> {
  const items = await getLibraryItems(userId, "artist");
  const artists = await ArtistModel.find(
    { id: { $in: items.map((item) => item.id) } },
    { _id: 0, id: 1, name: 1, images: 1 },
  ).lean<Pick<Artist, "id" | "name" | "images">[]>();
  const addedAtById = new Map(items.map((item) => [item.id, item.addedAt]));
  return artists
    .map(({ id, name, images }) => ({
      id,
      name,
      image: mediumImage(images),
      addedAt: addedAtById.get(id),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * All playlists in the user's library, in the order of Spotify. `items` has
 * the tracks of the user's own and collaborative playlists.
 */
export async function getPlaylistsWithItems(
  userId: string,
): Promise<PlaylistWithItems[]> {
  const playlists = await LibraryPlaylistModel.find({
    owner: new Types.ObjectId(userId),
    removedAt: null,
  })
    .sort({ position: 1 })
    .lean();
  return playlists.map((playlist) => ({
    id: playlist.id,
    name: playlist.name,
    description: playlist.description || undefined,
    image: playlist.image || undefined,
    own: playlist.own,
    editable: playlist.own || playlist.collaborative,
    collaborative: playlist.collaborative,
    public: playlist.public,
    creatorName: playlist.creatorName || undefined,
    snapshotId: playlist.snapshotId,
    total: playlist.total,
    items: playlist.items,
  }));
}

/** Liked songs that are in none of the user's own playlists, newest first. */
export async function getLikedTracksWithoutPlaylist(userId: string) {
  const [liked, playlists] = await Promise.all([
    getLikedTracks(userId),
    getPlaylistsWithItems(userId),
  ]);
  const inPlaylist = new Set(
    playlists
      .filter((playlist) => playlist.own)
      .flatMap((playlist) => playlist.items ?? [])
      .map((item) => item.id),
  );
  return liked.filter((track) => !inPlaylist.has(track.id));
}
