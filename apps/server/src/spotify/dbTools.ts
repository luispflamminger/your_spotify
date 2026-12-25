import mongoose from "mongoose";

import {
  addPlays,
  getCloseTrackId,
  storeFirstListenedAtIfLess,
  storeInUser,
} from "../database";
import { insertNew } from "../database/insertNew";
import {
  AlbumModel,
  ArtistModel,
  TrackModel,
  UserModel,
} from "../database/Models";
import { Album } from "../database/schemas/album";
import { Artist } from "../database/schemas/artist";
import { Infos } from "../database/schemas/info";
import {
  RecentlyPlayedTrack,
  SpotifyTrack,
  Track,
} from "../database/schemas/track";
import { SpotifyAPI, SpotifyRequestConfig } from "../tools/apis/spotifyApi";
import { getArtistFromOEmbed } from "../tools/apis/spotifyOEmbed";
import { longWriteDbLock } from "../tools/lock";
import { logger } from "../tools/logger";
import { Metrics } from "../tools/metrics";
import { minOfArray, uniqBy } from "../tools/misc";
import { compact } from "../tools/utils";
import {
  artistFromSpotify,
  isCatalogTrack,
  storeCatalogTracks,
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

// Spotify can give the time of a play a bit differently the next time.
const SAME_PLAY_SECONDS = 30;

/**
 * Stores the plays that the loop found and their tracks, and where the loop
 * continues. Plays that are stored already are left out. All this is under
 * one lock, because an import can add the same plays, and the cleanup after
 * the deletion of a user removes tracks without plays.
 */
export async function storeIterationOfLoop(
  userId: string,
  iterationTimestamp: number,
  items: RecentlyPlayedTrack[],
) {
  return longWriteDbLock.run(async () => {
    const added = await storeCatalogTracks(
      items.map((item) => item.track).filter(isCatalogTrack),
    );
    countAdded(userId, added);

    // Read it now: storing the tracks can add an artist to the blacklist.
    const user = await UserModel.findById(userId, {
      "settings.blacklistedArtists": 1,
    }).lean();
    const blacklist = new Set(user?.settings.blacklistedArtists);
    const infos: Omit<Infos, "owner">[] = [];
    for (const { track, played_at } of items) {
      const [primaryArtist] = track.artists;
      const date = new Date(played_at);
      const stored = await getCloseTrackId(
        userId,
        track.id,
        date,
        SAME_PLAY_SECONDS,
      );
      if (!primaryArtist || stored.length > 0) {
        continue;
      }
      infos.push({
        played_at: date,
        durationMs: track.duration_ms,
        albumId: track.album.id,
        primaryArtistId: primaryArtist.id,
        artistIds: track.artists.map((artist) => artist.id),
        id: track.id,
        ...(blacklist.has(primaryArtist.id) ? { blacklistedBy: "artist" } : {}),
      });
    }
    await addPlays(userId, infos);
    await storeInUser("_id", new mongoose.Types.ObjectId(userId), {
      lastTimestamp: iterationTimestamp,
    });
    const first = minOfArray(infos, (item) => item.played_at.getTime());
    if (first) {
      await storeFirstListenedAtIfLess(userId, new Date(first.min));
    }
    return { plays: infos.length, newArtistIds: added.artistIds };
  });
}

type AddedToCatalog = Awaited<
  ReturnType<typeof upsertCatalogFromSpotifyTracks>
>;

function countAdded(userId: string, added: AddedToCatalog) {
  Metrics.ingestedTracksTotal.inc({ user: userId }, added.trackIds.length);
  Metrics.ingestedAlbumsTotal.inc({ user: userId }, added.albumIds.length);
  Metrics.ingestedArtistsTotal.inc({ user: userId }, added.artistIds.length);
  logger.info(
    `Stored ${added.trackIds.length} new tracks, ${added.albumIds.length} albums and ${added.artistIds.length} artists`,
  );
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
  countAdded(userId, added);
  return added;
}
