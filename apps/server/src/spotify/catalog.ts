import { Model } from "mongoose";

import { insertNewById } from "../database/insertNew";
import { AlbumModel, ArtistModel, TrackModel } from "../database/Models";
import { Album, SpotifyAlbum } from "../database/schemas/album";
import { Artist, SpotifyArtist } from "../database/schemas/artist";
import { SpotifyTrack, Track } from "../database/schemas/track";
import { longWriteDbLock } from "../tools/lock";
import { chunk, uniqBy } from "../tools/misc";
import { compact } from "../tools/utils";
import {
  blacklistRenamedArtists,
  deleteUnusedLocals,
  mergeAlbums,
  mergeArtists,
  resolveTracks,
} from "./catalogMerge";
import { isLocalId, localAlbumId, localArtistId } from "./localIds";
import { loadNameIndex } from "./nameIndex";
import { unknownAlbum, unknownArtist } from "./provisional";
import {
  isUnknownName,
  UNKNOWN_ALBUM,
  UNKNOWN_ARTIST,
  UNKNOWN_NAME,
  UNKNOWN_SONG,
} from "./unknownNames";

const TRACKS_PER_STEP = 500;

/** A track object can have another ID than the one that was asked for. */
type CatalogTrack = SpotifyTrack & { linked_from?: { id?: string } };

const nameOr = (name: string | null | undefined, unknown: string) =>
  isUnknownName(name) ? unknown : name!;

/** The artists of a track or an album that Spotify still knows. */
const artistsOf = (item: { artists?: SpotifyArtist[] } | null | undefined) =>
  (item?.artists ?? []).filter((artist) => artist?.id);

const trackFromSpotify = (track: SpotifyTrack): Track => ({
  album: track.album?.id || unknownAlbum.id,
  artists: artistIdsOf(track),
  disc_number: track.disc_number,
  duration_ms: track.duration_ms,
  explicit: track.explicit,
  external_urls: track.external_urls,
  href: track.href,
  id: track.id,
  is_local: track.is_local,
  name: nameOr(track.name, UNKNOWN_SONG),
  preview_url: track.preview_url,
  track_number: track.track_number,
  type: track.type,
  uri: track.uri,
});

function artistIdsOf(track: SpotifyTrack) {
  const [own, ofAlbum] = [artistsOf(track), artistsOf(track.album)];
  const ids = (own.length > 0 ? own : ofAlbum).map((artist) => artist.id);
  return ids.length > 0 ? ids : [unknownArtist.id];
}

/**
 * Turns the album object inside a Spotify track into a stored album. That
 * object lacks only the track list and the copyrights of a full album, which
 * your_spotify does not show. Spotify no longer gives album genres.
 */
export const albumFromSpotify = (
  album: Omit<SpotifyAlbum, "tracks">,
): Album => ({
  album_type: album.album_type,
  artists: artistsOf(album).map((artist) => artist.id),
  copyrights: [],
  external_urls: album.external_urls,
  genres: [],
  href: album.href,
  id: album.id,
  images: album.images ?? [],
  name: nameOr(album.name, UNKNOWN_ALBUM),
  release_date: album.release_date,
  release_date_precision: album.release_date_precision,
  type: album.type,
  uri: album.uri,
});

/** The artist objects inside tracks and albums have no pictures. */
export const artistFromSpotify = (artist: SpotifyArtist): Artist => ({
  external_urls: artist.external_urls,
  genres: [],
  href: artist.href,
  id: artist.id,
  images: artist.images ?? [],
  name: nameOr(artist.name, UNKNOWN_ARTIST),
  type: artist.type,
  uri: artist.uri,
});

/** Local files have no ID at Spotify. */
export const hasSpotifyId = (
  track: SpotifyTrack | null | undefined,
): track is SpotifyTrack => Boolean(track?.id && !track.is_local);

/**
 * Local files and podcast episodes are not in the catalog. A track that
 * Spotify removed is an object without a name, which must not replace the
 * name from the streaming history.
 */
export const isCatalogTrack = (
  track: SpotifyTrack | null | undefined,
): track is SpotifyTrack =>
  hasSpotifyId(track) &&
  !isUnknownName(track.name) &&
  Boolean(track.album?.id) &&
  artistsOf(track).length > 0;

/**
 * Stores Spotify track objects with their albums and artists, and replaces
 * all provisional data that they explain: the tracks themselves, and the
 * albums and artists that were known only by name. This needs no Spotify
 * request, so every feature that gets full track objects from Spotify should
 * pass them on. Tracks that are stored already cost only a few queries.
 *
 * Returns the IDs that are new in the database. New artists have no picture
 * yet; the metadata job adds it.
 */
export async function upsertCatalogFromSpotifyTracks(tracks: SpotifyTrack[]) {
  const added = { trackIds: [], albumIds: [], artistIds: [] } as {
    trackIds: string[];
    albumIds: string[];
    artistIds: string[];
  };
  const catalogTracks = tracks.filter(isCatalogTrack);
  for (const part of chunk(catalogTracks, TRACKS_PER_STEP)) {
    const result = await longWriteDbLock.run(() => storeCatalogTracks(part));
    added.trackIds.push(...result.trackIds);
    added.albumIds.push(...result.albumIds);
    added.artistIds.push(...result.artistIds);
  }
  return added;
}

/**
 * One step of `upsertCatalogFromSpotifyTracks`, for callers that hold
 * longWriteDbLock already. All tracks must fulfil `isCatalogTrack`.
 */
export async function storeCatalogTracks(spotifyTracks: CatalogTrack[]) {
  const albums = uniqBy(
    spotifyTracks.map((track) => track.album),
    (album) => album.id,
  );
  const artists = uniqBy(
    [...albums.flatMap(artistsOf), ...spotifyTracks.flatMap(artistsOf)],
    (artist) => artist.id,
  );
  // Artists before albums before tracks, so that no stored document ever
  // refers to a missing one.
  const newArtists = await storeWithName(
    ArtistModel,
    artists.map(artistFromSpotify),
  );
  const newAlbums = await storeWithName(
    AlbumModel,
    albums.map(albumFromSpotify),
  );

  const { provisional, resolved } = await findProvisional(spotifyTracks);
  await blacklistRenamedArtists(findRenamedArtists(provisional, resolved));
  await resolveTracks(provisional, resolved.map(trackFromSpotify));

  // The resolved tracks come first: they are the best evidence for the real
  // album of a provisional one, because it was their album.
  await mergeByName(
    uniqBy(
      [...resolved, ...spotifyTracks].map((track) => track.album),
      (album) => album.id,
    ),
    artists,
  );

  const newTracks = await insertNewById(
    TrackModel,
    spotifyTracks.map(trackFromSpotify),
  );
  return {
    trackIds: newTracks.map((track) => track.id),
    albumIds: newAlbums.map((album) => album.id),
    artistIds: newArtists.map((artist) => artist.id),
  };
}

/**
 * Stores the tracks of plays, for callers that hold longWriteDbLock already.
 * Every track gets an entry in the catalogue, also if Spotify has removed it
 * and gives no name: the play happened.
 */
export async function storePlayedTracks(spotifyTracks: SpotifyTrack[]) {
  const added = await storeCatalogTracks(spotifyTracks.filter(isCatalogTrack));
  const incomplete = uniqBy(
    spotifyTracks.filter(
      (track): boolean => hasSpotifyId(track) && !isCatalogTrack(track),
    ),
    (track) => track.id,
  );
  const stored = new Set(
    await TrackModel.distinct("id", {
      id: { $in: incomplete.map((track) => track.id) },
    }),
  );
  const missing = incomplete.filter((track) => !stored.has(track.id));
  if (missing.length === 0) {
    return added;
  }
  const albums = missing.flatMap(({ album }) => (album?.id ? [album] : []));
  const artists = [...missing, ...albums].flatMap(artistsOf);
  const newArtists = await insertNewById(ArtistModel, [
    unknownArtist,
    ...artists.map(artistFromSpotify),
  ]);
  const newAlbums = await insertNewById(AlbumModel, [
    unknownAlbum,
    ...albums.map(albumFromSpotify),
  ]);
  await insertNewById(
    TrackModel,
    missing.map((track) => ({ ...trackFromSpotify(track), provisional: true })),
  );
  return {
    trackIds: [...added.trackIds, ...missing.map((track) => track.id)],
    albumIds: [...added.albumIds, ...newAlbums.map((album) => album.id)],
    artistIds: [...added.artistIds, ...newArtists.map((artist) => artist.id)],
  };
}

/**
 * Inserts the artists or albums that are not stored yet, and returns them.
 * One that is stored without a name gets the name that it has now.
 */
async function storeWithName<T extends { id: string; name: string }>(
  model: Model<T>,
  items: T[],
) {
  const added = await insertNewById(model, items);
  const named = items.filter(({ name }) => !isUnknownName(name));
  const unnamed = await model
    .find(
      { id: { $in: named.map(({ id }) => id) }, name: UNKNOWN_NAME },
      { _id: 0, id: 1 },
    )
    .lean<{ id: string }[]>();
  for (const { id } of unnamed) {
    const { name } = named.find((item) => item.id === id)!;
    await model.updateOne({ id }, { $set: { name } });
  }
  return added;
}

/** Finds the stored provisional tracks that `spotifyTracks` describe. */
async function findProvisional(spotifyTracks: CatalogTrack[]) {
  const byId = new Map<string, SpotifyTrack>();
  for (const track of spotifyTracks) {
    // Spotify can replace a track by the same recording with another ID. The
    // plays keep the ID that they were recorded with.
    const originalId = track.linked_from?.id;
    if (originalId) {
      byId.set(originalId, {
        ...track,
        id: originalId,
        uri: `spotify:track:${originalId}`,
      });
    }
  }
  for (const track of spotifyTracks) {
    byId.set(track.id, track);
  }
  const provisional = await TrackModel.find({
    id: { $in: [...byId.keys()] },
    provisional: true,
  }).lean<Track[]>();
  return {
    provisional,
    resolved: provisional.map((track) => byId.get(track.id)!),
  };
}

/**
 * The real first artists of tracks whose provisional artist has the name of
 * none of the real ones, by the provisional ID.
 */
function findRenamedArtists(provisional: Track[], resolved: SpotifyTrack[]) {
  const renamed = new Map<string, Set<string>>();
  provisional.forEach((old, i) => {
    const track = resolved[i]!;
    const oldId = old.artists[0] ?? "";
    const artists = artistsOf(track);
    const hasOldName = [...artists, ...artistsOf(track.album)].some(
      ({ name }) => name && localArtistId(name) === oldId,
    );
    if (isLocalId(oldId) && !hasOldName) {
      const realIds = renamed.get(oldId) ?? new Set();
      renamed.set(oldId, realIds.add(artists[0]!.id));
    }
  });
  return renamed;
}

/** Merges the provisional albums and artists with the names of real ones. */
async function mergeByName(albums: SpotifyAlbum[], artists: SpotifyArtist[]) {
  const realArtists = new Map<string, string>();
  // Spotify gives no name for some removed artists.
  for (const artist of artists.filter(({ name }) => name)) {
    const localId = localArtistId(artist.name);
    if (!realArtists.has(localId)) {
      realArtists.set(localId, artist.id);
    }
  }
  const realAlbums = new Map<string, string>();
  for (const album of albums.filter(({ name }) => name)) {
    for (const artist of artistsOf(album).filter(({ name }) => name)) {
      const localId = localAlbumId(artist.name, album.name);
      if (!realAlbums.has(localId)) {
        realAlbums.set(localId, album.id);
      }
    }
  }
  await mergeStored(realArtists, realAlbums);
}

async function mergeStored(
  realArtists: Map<string, string>,
  realAlbums: Map<string, string>,
) {
  const [localArtists, localAlbums] = await Promise.all([
    ArtistModel.distinct("id", { id: { $in: [...realArtists.keys()] } }),
    AlbumModel.distinct("id", { id: { $in: [...realAlbums.keys()] } }),
  ]);
  const pick = (ids: string[], realIds: Map<string, string>) =>
    new Map(ids.map((id) => [id, realIds.get(id)!]));
  await mergeAlbums(pick(localAlbums, realAlbums));
  await mergeArtists(pick(localArtists, realArtists));
}

/**
 * Stores artist objects from Spotify, for example followed artists. They have
 * pictures, unlike the artists inside tracks.
 */
export async function upsertArtistsFromSpotify(
  spotifyArtists: SpotifyArtist[],
) {
  const artists = compact(spotifyArtists).filter((artist) => artist.id);
  if (artists.length === 0) {
    return;
  }
  await longWriteDbLock.run(async () => {
    await storeWithName(ArtistModel, artists.map(artistFromSpotify));
    const withPicture = artists.filter((artist) => artist.images?.[0]);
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
    await mergeByName([], artists);
  });
}

/**
 * Merges all provisional albums and artists for which a real one with the
 * same name is stored, and deletes unused provisional ones. Finishes merges
 * that a restart interrupted, and covers real data that was stored without
 * `upsertCatalogFromSpotifyTracks`.
 */
export async function mergeKnownNames() {
  await longWriteDbLock.run(async () => {
    const hasLocals =
      (await ArtistModel.exists({ provisional: true })) ??
      (await AlbumModel.exists({ provisional: true }));
    if (!hasLocals) {
      return;
    }
    const { artistIdByLocalId, albumByLocalId } = await loadNameIndex();
    const [localArtists, localAlbums] = await Promise.all([
      ArtistModel.distinct("id", { provisional: true }),
      AlbumModel.distinct("id", { provisional: true }),
    ]);
    const known = (ids: string[], realId: (id: string) => string | undefined) =>
      new Map(
        ids.flatMap((id) => {
          const real = realId(id);
          return real ? [[id, real] as const] : [];
        }),
      );
    await mergeAlbums(known(localAlbums, (id) => albumByLocalId.get(id)?.id));
    await mergeArtists(known(localArtists, (id) => artistIdByLocalId.get(id)));
    await deleteUnusedLocals(localAlbums, localArtists);
  });
}
