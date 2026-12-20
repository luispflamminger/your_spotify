import mongoose, { Model } from "mongoose";

import {
  addTrackIdsToUser,
  storeInUser,
  storeFirstListenedAtIfLess,
} from "../database";
import { TrackModel, AlbumModel, ArtistModel } from "../database/Models";
import { Album } from "../database/schemas/album";
import { Artist, SpotifyArtist } from "../database/schemas/artist";
import { Infos } from "../database/schemas/info";
import { SpotifyTrack, Track } from "../database/schemas/track";
import { SpotifyAPI, SpotifyRequestConfig } from "../tools/apis/spotifyApi";
import { getArtistFromOEmbed } from "../tools/apis/spotifyOEmbed";
import { longWriteDbLock } from "../tools/lock";
import { logger } from "../tools/logger";
import { Metrics } from "../tools/metrics";
import { minOfArray, uniqBy } from "../tools/misc";
import { compact } from "../tools/utils";

// MongoDB error code of a write that breaks a unique index.
const DUPLICATE_KEY_ERROR = 11000;

/** Turns a track object of the Spotify Web API into a stored track. */
const trackFromSpotify = (track: SpotifyTrack): Track => ({
  ...track,
  album: track.album.id,
  artists: track.artists.map((e) => e.id),
});

/**
 * Turns the album object inside a Spotify track into a stored album. That
 * object lacks only the track list and the copyrights of a full album, which
 * your_spotify does not show. Spotify no longer gives album genres.
 */
const albumFromSpotifyTrack = (track: SpotifyTrack): Album => {
  const { album } = track;
  return {
    album_type: album.album_type,
    artists: album.artists.map((art) => art.id),
    copyrights: [],
    external_urls: album.external_urls,
    genres: [],
    href: album.href,
    id: album.id,
    images: album.images,
    name: album.name,
    release_date: album.release_date,
    release_date_precision: album.release_date_precision,
    type: album.type,
    uri: album.uri,
  };
};

export const getTracks = async (
  userId: string,
  ids: string[],
  config?: SpotifyRequestConfig,
) => {
  const client = new SpotifyAPI(userId);
  const spotifyTracks = compact(await client.getTracks(ids, config));

  const tracks = spotifyTracks.map<Track>((track) => {
    logger.info(
      `Storing non existing track ${track.name} by ${track.artists[0]?.name}`,
    );
    return trackFromSpotify(track);
  });
  Metrics.ingestedTracksTotal.inc({ user: userId }, tracks.length);

  return tracks;
};

export const getAlbums = async (
  userId: string,
  ids: string[],
  config?: SpotifyRequestConfig,
) => {
  const client = new SpotifyAPI(userId);
  const spotifyAlbums = compact(await client.getAlbums(ids, config));

  const albums: Album[] = spotifyAlbums.map((alb) => {
    logger.info(
      `Storing non existing album ${alb.name} by ${alb.artists[0]?.name}`,
    );

    return { ...alb, artists: alb.artists.map((art) => art.id) };
  });
  Metrics.ingestedAlbumsTotal.inc({ user: userId }, albums.length);

  return albums;
};

/**
 * Gets artists by ID from Spotify's oEmbed endpoint, which does not use the
 * Web API quota. Only the artists that oEmbed cannot give come from the Web
 * API.
 */
export const getArtists = async (
  userId: string,
  ids: string[],
  config?: SpotifyRequestConfig,
) => {
  const artists: Artist[] = [];
  const failedIds: string[] = [];
  for (const id of ids) {
    try {
      const artist = await getArtistFromOEmbed(id);
      if (artist) {
        artists.push(artist);
      }
    } catch (e) {
      logger.warn(`Could not get artist ${id} from oEmbed`, e);
      failedIds.push(id);
    }
  }
  if (failedIds.length > 0) {
    const client = new SpotifyAPI(userId);
    artists.push(...compact(await client.getArtists(failedIds, config)));
  }

  for (const artist of artists) {
    logger.info(`Storing non existing artist ${artist.name}`);
  }

  Metrics.ingestedArtistsTotal.inc({ user: userId }, artists.length);

  return artists;
};

/**
 * Gets artists from Spotify's oEmbed endpoint. An artist that oEmbed cannot
 * give is stored from the short artist object in the track data, with its
 * name but without a picture. So play recording and imports never wait for
 * the Web API quota because of an artist.
 */
const getArtistsWithoutQuota = async (
  userId: string,
  spotifyArtists: SpotifyArtist[],
) => {
  const artists: Artist[] = [];
  for (const spotifyArtist of spotifyArtists) {
    let artist: Artist | undefined;
    try {
      artist = await getArtistFromOEmbed(spotifyArtist.id);
      if (!artist) {
        logger.warn(`oEmbed does not know artist ${spotifyArtist.id}`);
      }
    } catch (e) {
      logger.warn(`Could not get artist ${spotifyArtist.id} from oEmbed`, e);
    }
    artists.push(
      artist ?? {
        external_urls: spotifyArtist.external_urls,
        genres: [],
        href: spotifyArtist.href,
        id: spotifyArtist.id,
        images: [],
        name: spotifyArtist.name,
        type: spotifyArtist.type,
        uri: spotifyArtist.uri,
      },
    );
    logger.info(`Storing non existing artist ${spotifyArtist.name}`);
  }
  Metrics.ingestedArtistsTotal.inc({ user: userId }, artists.length);
  return artists;
};

/**
 * Returns the tracks, albums and artists of `spotifyTracks` that are not in
 * the database yet, ready to store. Tracks and albums come from the track
 * objects, so they need no Spotify request. Artists come from
 * getArtistsWithoutQuota.
 */
export const getTracksAlbumsArtists = async (
  userId: string,
  spotifyTracks: SpotifyTrack[],
) => {
  // Local files have no Spotify IDs and are not stored.
  const catalogTracks = spotifyTracks.filter(
    (track) => track.id && !track.is_local,
  );
  const ids = catalogTracks.map((track) => track.id);
  const storedTracks: Track[] = await TrackModel.find({ id: { $in: ids } });
  const storedTrackIds = new Set(storedTracks.map((track) => track.id));
  const missingTracks = uniqBy(
    catalogTracks.filter((track) => !storedTrackIds.has(track.id)),
    (track) => track.id,
  );

  if (missingTracks.length === 0) {
    logger.info("No missing tracks, passing...");
    return { tracks: [], albums: [], artists: [] };
  }

  const tracks = missingTracks.map((track) => {
    logger.info(
      `Storing non existing track ${track.name} by ${track.artists[0]?.name}`,
    );
    return trackFromSpotify(track);
  });
  Metrics.ingestedTracksTotal.inc({ user: userId }, tracks.length);

  const relatedAlbums = uniqBy(
    missingTracks.map(albumFromSpotifyTrack),
    (album) => album.id,
  );
  const storedAlbums: Album[] = await AlbumModel.find({
    id: { $in: relatedAlbums.map((album) => album.id) },
  });
  const storedAlbumIds = new Set(storedAlbums.map((album) => album.id));
  const albums = relatedAlbums.filter((album) => !storedAlbumIds.has(album.id));
  for (const album of albums) {
    logger.info(`Storing non existing album ${album.name}`);
  }
  Metrics.ingestedAlbumsTotal.inc({ user: userId }, albums.length);

  // The artists of the tracks and of their albums.
  const relatedArtists = uniqBy(
    missingTracks.flatMap((track) => [
      ...track.artists,
      ...track.album.artists,
    ]),
    (artist) => artist.id,
  );
  const storedArtists: Artist[] = await ArtistModel.find({
    id: { $in: relatedArtists.map((artist) => artist.id) },
  });
  const storedArtistIds = new Set(storedArtists.map((artist) => artist.id));
  const artists = await getArtistsWithoutQuota(
    userId,
    relatedArtists.filter((artist) => !storedArtistIds.has(artist.id)),
  );

  return { tracks, albums, artists };
};

/**
 * Inserts the documents and skips those whose ID is stored already. Play
 * recording and an import can store the same item at the same time.
 */
async function insertNew<T>(model: Model<T>, docs: T[]) {
  if (docs.length === 0) {
    return;
  }
  try {
    await model.insertMany(docs, { ordered: false });
  } catch (e) {
    // Mongoose replaces the driver's WriteError objects with plain copies,
    // which keep the error code only in `err.code`.
    const writeErrors: { code?: number; err?: { code?: number } }[] =
      (e as any)?.writeErrors ?? [];
    const onlyDuplicates =
      writeErrors.length > 0 &&
      writeErrors.every(
        (writeError) =>
          (writeError.code ?? writeError.err?.code) === DUPLICATE_KEY_ERROR,
      );
    if (!onlyDuplicates) {
      throw e;
    }
  }
}

export async function storeTrackAlbumArtist({
  tracks,
  albums,
  artists,
}: {
  tracks?: Track[];
  albums?: Album[];
  artists?: Artist[];
}) {
  if (tracks) {
    await insertNew(
      TrackModel,
      uniqBy(tracks, (item) => item.id),
    );
  }
  if (albums) {
    await insertNew(
      AlbumModel,
      uniqBy(albums, (item) => item.id),
    );
  }
  if (artists) {
    await insertNew(
      ArtistModel,
      uniqBy(artists, (item) => item.id),
    );
  }
}

export async function storeIterationOfLoop(
  userId: string,
  iterationTimestamp: number,
  tracks: Track[],
  albums: Album[],
  artists: Artist[],
  infos: Omit<Infos, "owner">[],
) {
  await longWriteDbLock.lock();

  await storeTrackAlbumArtist({ tracks, albums, artists });

  await addTrackIdsToUser(userId, infos);

  await storeInUser("_id", new mongoose.Types.ObjectId(userId), {
    lastTimestamp: iterationTimestamp,
  });

  const min = minOfArray(infos, (item) => item.played_at.getTime());

  if (min) {
    const minInfo = infos[min.minIndex]?.played_at;
    if (minInfo) {
      await storeFirstListenedAtIfLess(userId, minInfo);
    }
  }

  longWriteDbLock.unlock();
}
