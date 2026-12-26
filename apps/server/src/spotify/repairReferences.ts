import { insertNewById } from "../database/insertNew";
import {
  AlbumModel,
  ArtistModel,
  InfosModel,
  TrackModel,
} from "../database/Models";
import { longWriteDbLock } from "../tools/lock";
import { logger } from "../tools/logger";
import { syncBlacklist } from "./catalogMerge";
import { unknownAlbum, unknownArtist } from "./provisional";
import { UNKNOWN_ALBUM, UNKNOWN_ARTIST, UNKNOWN_SONG } from "./unknownNames";

/**
 * Completes tracks, albums and artists that an older version of the server
 * stored without a name, an album or an artist, as Spotify gave them.
 */
export async function repairIncompleteCatalog() {
  await longWriteDbLock.run(async () => {
    const noName = { name: { $in: [null, ""] } };
    // An entry without an ID is no album or artist either.
    const noAlbum = { album: { $in: [null, ""] } };
    const noArtist = {
      $or: [{ artists: { $size: 0 } }, { "artists.0": { $in: [null, ""] } }],
    };
    const incompleteTrack = { $or: [noName, noAlbum, noArtist] };
    const [track, album, artist] = await Promise.all([
      TrackModel.exists(incompleteTrack),
      AlbumModel.exists(noName),
      ArtistModel.exists(noName),
    ]);
    if (!track && !album && !artist) {
      return;
    }
    if (track) {
      await insertNewById(ArtistModel, [unknownArtist]);
      await insertNewById(AlbumModel, [unknownAlbum]);
      // The metadata job asks Spotify for provisional tracks once.
      await TrackModel.updateMany(incompleteTrack, {
        $set: { provisional: true },
      });
    }
    const results = [
      await TrackModel.updateMany(noName, { $set: { name: UNKNOWN_SONG } }),
      await TrackModel.updateMany(noAlbum, {
        $set: { album: unknownAlbum.id },
      }),
      await TrackModel.updateMany(noArtist, {
        $set: { artists: [unknownArtist.id] },
      }),
      await AlbumModel.updateMany(noName, { $set: { name: UNKNOWN_ALBUM } }),
      await ArtistModel.updateMany(noName, { $set: { name: UNKNOWN_ARTIST } }),
    ];
    const count = results.reduce(
      (sum, result) => sum + result.modifiedCount,
      0,
    );
    logger.info(`Completed ${count} entries of the catalogue without a name`);
  });
}

/**
 * Repairs plays and tracks whose album or artist is not stored. This happens
 * when an older version of the server ran in between: it knows nothing about
 * provisional tracks. So it records a play of one with the real IDs of
 * Spotify, but does not store their album and artist.
 *
 * Such a play gets the IDs of its stored track again, until the metadata job
 * completes the track. A track that lacks its own album or artist waits for
 * that job too.
 */
export async function repairMissingReferences() {
  await longWriteDbLock.run(async () => {
    const [
      albumIds,
      artistIds,
      playedAlbums,
      playedArtists,
      primaryArtists,
      trackAlbums,
      trackArtists,
    ] = await Promise.all([
      AlbumModel.distinct("id"),
      ArtistModel.distinct("id"),
      InfosModel.distinct("albumId"),
      InfosModel.distinct("artistIds"),
      InfosModel.distinct("primaryArtistId"),
      TrackModel.distinct("album"),
      TrackModel.distinct("artists"),
    ]);
    const albums = new Set(albumIds);
    const artists = new Set(artistIds);

    const lostAlbums = trackAlbums.filter((id) => !albums.has(id));
    const lostArtists = trackArtists.filter((id) => !artists.has(id));
    if (lostAlbums.length > 0 || lostArtists.length > 0) {
      const { modifiedCount } = await TrackModel.updateMany(
        {
          provisional: { $ne: true },
          $or: [
            { album: { $in: lostAlbums } },
            { artists: { $in: lostArtists } },
          ],
        },
        { $set: { provisional: true }, $unset: { lookedUpAt: 1 } },
      );
      logger.info(`${modifiedCount} tracks wait for their album or artist`);
    }

    const missingAlbums = playedAlbums.filter((id) => !albums.has(id));
    const missingArtists = [...playedArtists, ...primaryArtists].filter(
      (id) => !artists.has(id),
    );
    if (missingAlbums.length === 0 && missingArtists.length === 0) {
      return;
    }
    const broken = {
      $or: [
        { albumId: { $in: missingAlbums } },
        { artistIds: { $in: missingArtists } },
        { primaryArtistId: { $in: missingArtists } },
      ],
    };
    const tracks = await TrackModel.find(
      { id: { $in: await InfosModel.distinct("id", broken) } },
      { _id: 0, id: 1, album: 1, artists: 1 },
    ).lean();
    const complete = tracks.filter(
      (track) =>
        albums.has(track.album) &&
        track.artists.length > 0 &&
        track.artists.every((id) => artists.has(id)),
    );
    if (complete.length === 0) {
      return;
    }
    const { modifiedCount } = await InfosModel.bulkWrite(
      complete.map((track) => ({
        updateMany: {
          filter: { ...broken, id: track.id },
          update: {
            $set: {
              albumId: track.album,
              primaryArtistId: track.artists[0]!,
              artistIds: track.artists,
            },
            $unset: { releaseId: 1 },
          },
        },
      })),
      { ordered: false },
    );
    await syncBlacklist({ id: { $in: complete.map((track) => track.id) } });
    logger.info(`Repaired ${modifiedCount} plays without album or artist`);
  });
}
