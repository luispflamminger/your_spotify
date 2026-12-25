import {
  AlbumModel,
  ArtistModel,
  InfosModel,
  TrackModel,
} from "../../database/Models";
import { User } from "../../database/schemas/user";
import { spotifyHttpClientFactory } from "../../tools/apis/queuedHttpClient.providers";
import { DAILY_LOOKUPS, countRecentLookups } from "./lookups";

const LOCAL = /^local-/;
const WITHOUT_IMAGE = { "images.0": { $exists: false } };

async function countPlays(owner: User["_id"]) {
  const [byTrack, provisionalIds, withoutAlbum, withoutArtist] =
    await Promise.all([
      InfosModel.aggregate<{ _id: string; count: number }>([
        { $match: { owner } },
        { $group: { _id: "$id", count: { $sum: 1 } } },
      ]),
      TrackModel.find({ provisional: true }, { _id: 0, id: 1 }).lean(),
      InfosModel.countDocuments({ owner, albumId: LOCAL }),
      InfosModel.countDocuments({ owner, primaryArtistId: LOCAL }),
    ]);
  const provisional = new Set(provisionalIds.map((track) => track.id));
  let total = 0;
  let complete = 0;
  for (const { _id, count } of byTrack) {
    total += count;
    if (!provisional.has(_id)) {
      complete += count;
    }
  }
  return {
    total,
    complete,
    withAlbum: total - withoutAlbum,
    withArtist: total - withoutArtist,
  };
}

/** How much of the stored music still waits for data of Spotify. */
export async function getMetadataStatus(user: Pick<User, "_id">) {
  const [
    plays,
    tracks,
    provisionalTracks,
    unavailableTracks,
    albums,
    provisionalAlbums,
    albumsWithoutImage,
    artists,
    provisionalArtists,
    artistsWithoutImage,
    lookupsLastDay,
  ] = await Promise.all([
    countPlays(user._id),
    TrackModel.estimatedDocumentCount(),
    TrackModel.countDocuments({ provisional: true }),
    TrackModel.countDocuments({
      provisional: true,
      lookedUpAt: { $exists: true },
    }),
    AlbumModel.estimatedDocumentCount(),
    AlbumModel.countDocuments({ provisional: true }),
    AlbumModel.countDocuments(WITHOUT_IMAGE),
    ArtistModel.estimatedDocumentCount(),
    ArtistModel.countDocuments({ provisional: true }),
    ArtistModel.countDocuments(WITHOUT_IMAGE),
    countRecentLookups(),
  ]);
  return {
    /** Plays of the user, and how many of them have real data. */
    plays,
    tracks: {
      total: tracks,
      provisional: provisionalTracks,
      /** Provisional tracks that Spotify does not know any more. */
      unavailable: unavailableTracks,
    },
    albums: {
      total: albums,
      provisional: provisionalAlbums,
      withoutImage: albumsWithoutImage,
    },
    artists: {
      total: artists,
      provisional: provisionalArtists,
      withoutImage: artistsWithoutImage,
    },
    lookups: { lastDay: lookupsLastDay, perDay: DAILY_LOOKUPS },
    quotaBlockedUntil:
      spotifyHttpClientFactory.getQuotaBlockedUntil("catalog") ?? null,
  };
}
