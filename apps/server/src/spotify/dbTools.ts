import mongoose from "mongoose";

import { addPlays, storeInUser, storeFirstListenedAtIfLess } from "../database";
import { insertNew } from "../database/insertNew";
import { TrackModel, AlbumModel, ArtistModel } from "../database/Models";
import { Album } from "../database/schemas/album";
import { Artist } from "../database/schemas/artist";
import { Infos } from "../database/schemas/info";
import { SpotifyTrack, Track } from "../database/schemas/track";
import { SpotifyAPI, SpotifyRequestConfig } from "../tools/apis/spotifyApi";
import { getArtistFromOEmbed } from "../tools/apis/spotifyOEmbed";
import { longWriteDbLock } from "../tools/lock";
import { logger } from "../tools/logger";
import { Metrics } from "../tools/metrics";
import { minOfArray, uniqBy } from "../tools/misc";
import { compact } from "../tools/utils";
import {
  artistFromSpotify,
  trackFromSpotify,
  upsertCatalogFromSpotifyTracks,
} from "./catalog";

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
    const spotifyArtists = compact(await client.getArtists(failedIds, config));
    artists.push(...spotifyArtists.map(artistFromSpotify));
  }

  for (const artist of artists) {
    logger.info(`Storing non existing artist ${artist.name}`);
  }

  Metrics.ingestedArtistsTotal.inc({ user: userId }, artists.length);

  return artists;
};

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

/** Stores the plays that the loop found, and where it continues. */
export async function storeIterationOfLoop(
  userId: string,
  iterationTimestamp: number,
  infos: Omit<Infos, "owner">[],
) {
  await longWriteDbLock.run(async () => {
    await addPlays(userId, infos);
    await storeInUser("_id", new mongoose.Types.ObjectId(userId), {
      lastTimestamp: iterationTimestamp,
    });
    const first = minOfArray(infos, (item) => item.played_at.getTime());
    if (first) {
      await storeFirstListenedAtIfLess(userId, new Date(first.min));
    }
  });
}

/**
 * Stores the tracks of plays with their albums and artists. New artists have
 * no picture yet, see addArtistPictures.
 */
export async function storeTracksOfPlays(
  userId: string,
  spotifyTracks: SpotifyTrack[],
) {
  const added = await upsertCatalogFromSpotifyTracks(spotifyTracks);
  Metrics.ingestedTracksTotal.inc({ user: userId }, added.trackIds.length);
  Metrics.ingestedAlbumsTotal.inc({ user: userId }, added.albumIds.length);
  Metrics.ingestedArtistsTotal.inc({ user: userId }, added.artistIds.length);
  logger.info(
    `Stored ${added.trackIds.length} new tracks, ${added.albumIds.length} albums and ${added.artistIds.length} artists`,
  );
  return added;
}
