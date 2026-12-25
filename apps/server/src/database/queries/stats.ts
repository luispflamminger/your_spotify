import { Timesplit } from "../../tools/types";
import { AlbumModel, InfosModel, TrackModel } from "../Models";
import { User } from "../schemas/user";
import {
  basicMatch,
  getGroupByDateProjection,
  getGroupingByTimeSplit,
  getTrackSortType,
  getTrackSumType,
  lightAlbumLookupPipeline,
  lightArtistLookupPipeline,
  lightTrackLookupPipeline,
  Metric,
  sortByTimeSplit,
} from "./statsTools";

export interface ItemType {
  /** The ID on a play. */
  field: "id" | "albumId" | "primaryArtistId";
  /** Set on plays whose ID is not the main one, see features/duplicates. */
  mainField?: "songId" | "releaseId";
  /** The ID that statistics count a play for. */
  key: string | { $ifNull: string[] };
  collection: string;
}

export const ItemType = {
  track: {
    field: "id",
    mainField: "songId",
    key: { $ifNull: ["$songId", "$id"] },
    collection: "tracks",
  },
  album: {
    field: "albumId",
    mainField: "releaseId",
    key: { $ifNull: ["$releaseId", "$albumId"] },
    collection: "albums",
  },
  artist: {
    field: "primaryArtistId",
    key: "$primaryArtistId",
    collection: "artists",
  },
} as const satisfies Record<string, ItemType>;

const SONG = ItemType.track.key;
const ALBUM = ItemType.album.key;

export const getMostListenedSongs = async (
  user: User,
  start: Date,
  end: Date,
  timeSplit: Timesplit = Timesplit.hour,
) => {
  const res = await InfosModel.aggregate([
    ...basicMatch(user._id, start, end),
    {
      $project: {
        ...getGroupByDateProjection(user.settings.timezone, timeSplit),
        song: SONG,
      },
    },

    {
      $group: {
        _id: { ...getGroupingByTimeSplit(timeSplit), track: "$song" },
        count: { $sum: 1 },
      },
    },
    { $sort: { count: -1, "_id.track": 1 } },
    {
      $group: {
        _id: getGroupingByTimeSplit(timeSplit, "_id"),
        tracks: { $push: "$_id.track" },
        counts: { $push: "$count" },
      },
    },
    {
      $project: {
        _id: 1,
        tracks: { $slice: ["$tracks", user.settings.nbElements] },
        counts: { $slice: ["$counts", user.settings.nbElements] },
      },
    },
    { $unwind: { path: "$tracks", includeArrayIndex: "trackIdx" } },
    {
      $lookup: {
        from: "tracks",
        localField: "tracks",
        foreignField: "id",
        as: "tracks",
      },
    },
    { $unwind: "$tracks" },
    {
      $lookup: {
        from: "albums",
        localField: "tracks.album",
        foreignField: "id",
        as: "tracks.album",
      },
    },
    { $unwind: "$tracks.album" },
    {
      $group: {
        _id: getGroupingByTimeSplit(timeSplit, "_id"),
        tracks: { $push: "$tracks" },
        counts: { $push: { $arrayElemAt: ["$counts", "$trackIdx"] } },
      },
    },
    ...sortByTimeSplit(timeSplit, "_id"),
  ]);
  return res;
};

export const getMostListenedArtist = async (
  user: User,
  start: Date,
  end: Date,
  timeSplit = Timesplit.hour,
) => {
  const res = await InfosModel.aggregate([
    ...basicMatch(user._id, start, end),
    {
      $project: {
        ...getGroupByDateProjection(user.settings.timezone, timeSplit),
        durationMs: 1,
        primaryArtistId: 1,
        id: 1,
      },
    },
    {
      $group: {
        _id: {
          ...getGroupingByTimeSplit(timeSplit),
          artistId: "$primaryArtistId",
        },
        count: { $sum: getTrackSumType(user, "$durationMs") },
      },
    },
    { $sort: { count: -1, "_id.artistId": 1 } },
    {
      $group: {
        _id: getGroupingByTimeSplit(timeSplit, "_id"),
        artists: { $push: "$_id.artistId" },
        counts: { $push: "$count" },
      },
    },
    {
      $project: {
        _id: 1,
        artists: { $slice: ["$artists", user.settings.nbElements] },
        counts: { $slice: ["$counts", user.settings.nbElements] },
      },
    },
    { $unwind: { path: "$artists", includeArrayIndex: "artIdx" } },
    {
      $lookup: {
        from: "artists",
        localField: "artists",
        foreignField: "id",
        as: "artists",
      },
    },
    { $unwind: "$artists" },
    {
      $group: {
        _id: getGroupingByTimeSplit(timeSplit, "_id"),
        artists: { $push: "$artists" },
        counts: { $push: { $arrayElemAt: ["$counts", "$artIdx"] } },
      },
    },
    ...sortByTimeSplit(timeSplit, "_id"),
  ]);
  return res;
};

export const getSongsPer = async (
  user: User,
  start: Date,
  end: Date,
  timeSplit = Timesplit.day,
) => {
  const res = await InfosModel.aggregate([
    ...basicMatch(user._id, start, end),
    {
      $project: {
        ...getGroupByDateProjection(user.settings.timezone, timeSplit),
        song: SONG,
      },
    },
    {
      $group: {
        _id: getGroupingByTimeSplit(timeSplit),
        count: { $sum: 1 },
        differents: { $addToSet: "$song" },
      },
    },
    { $unwind: "$differents" },
    {
      $group: {
        _id: "$_id",
        count: { $first: "$count" },
        differents: { $sum: 1 },
      },
    },
    ...sortByTimeSplit(timeSplit, "_id"),
  ]);
  return res;
};

export const getTimePer = async (
  user: User,
  start: Date,
  end: Date,
  timeSplit = Timesplit.day,
) => {
  const res = await InfosModel.aggregate([
    ...basicMatch(user._id, start, end),
    {
      $project: {
        ...getGroupByDateProjection(user.settings.timezone, timeSplit),
        durationMs: 1,
        id: 1,
      },
    },
    {
      $group: {
        _id: getGroupingByTimeSplit(timeSplit),
        count: { $sum: "$durationMs" },
      },
    },
    ...sortByTimeSplit(timeSplit, "_id"),
  ]);
  return res;
};

/** Average release year of the played albums. Albums without a date are left out. */
export const albumDateRatio = async (
  user: User,
  start: Date,
  end: Date,
  timeSplit = Timesplit.day,
) => {
  const periods = await InfosModel.aggregate<{
    _id: Record<string, number> | null;
    albums: { id: string; plays: number }[];
  }>([
    ...basicMatch(user._id, start, end),
    {
      $project: {
        ...getGroupByDateProjection(user.settings.timezone, timeSplit),
        albumId: 1,
      },
    },
    {
      $group: {
        _id: { ...getGroupingByTimeSplit(timeSplit), albumId: "$albumId" },
        plays: { $sum: 1 },
      },
    },
    {
      $group: {
        _id: getGroupingByTimeSplit(timeSplit, "_id"),
        albums: { $push: { id: "$_id.albumId", plays: "$plays" } },
      },
    },
    ...sortByTimeSplit(timeSplit, "_id"),
  ]);

  // One query for all albums is faster than a lookup for each album and
  // period.
  const ids = new Set(periods.flatMap(({ albums }) => albums.map((a) => a.id)));
  const albums = await AlbumModel.collection
    .find<{ id: string; release_date?: string }>(
      { id: { $in: [...ids] } },
      { projection: { _id: 0, id: 1, release_date: 1 } },
    )
    .toArray();
  const years = new Map(
    albums.map((album) => [
      album.id,
      Number.parseInt(album.release_date ?? "", 10),
    ]),
  );

  return periods.flatMap((period) => {
    const dated = period.albums.filter(({ id }) => (years.get(id) ?? 0) > 0);
    const count = dated.reduce((sum, { plays }) => sum + plays, 0);
    const total = dated.reduce(
      (sum, { id, plays }) => sum + years.get(id)! * plays,
      0,
    );
    return count > 0
      ? [{ _id: period._id, totalYear: total / count, count }]
      : [];
  });
};

export const featRatio = async (
  user: User,
  start: Date,
  end: Date,
  timeSplit: Timesplit,
) => {
  // infos already carries `artistIds`, so the per-play `tracks` lookup is
  // unnecessary — compute the artist count from the denormalized field.
  const res = await InfosModel.aggregate([
    ...basicMatch(user._id, start, end),
    {
      $project: {
        ...getGroupByDateProjection(user.settings.timezone, timeSplit),
        artistsSize: { $size: { $ifNull: ["$artistIds", []] } },
      },
    },
    {
      $group: {
        _id: getGroupingByTimeSplit(timeSplit),
        1: {
          $sum: {
            $cond: { if: { $eq: ["$artistsSize", 1] }, then: 1, else: 0 },
          },
        },
        2: {
          $sum: {
            $cond: { if: { $eq: ["$artistsSize", 2] }, then: 1, else: 0 },
          },
        },
        3: {
          $sum: {
            $cond: { if: { $eq: ["$artistsSize", 3] }, then: 1, else: 0 },
          },
        },
        4: {
          $sum: {
            $cond: { if: { $eq: ["$artistsSize", 4] }, then: 1, else: 0 },
          },
        },
        5: {
          $sum: {
            $cond: { if: { $eq: ["$artistsSize", 5] }, then: 1, else: 0 },
          },
        },
        totalPeople: { $sum: "$artistsSize" },
        count: { $sum: 1 },
      },
    },
    {
      $project: {
        _id: 1,
        1: 1,
        2: 1,
        3: 1,
        4: 1,
        5: 1,
        count: 1,
        totalPeople: 1,
        average: { $divide: ["$totalPeople", "$count"] },
      },
    },
    ...sortByTimeSplit(timeSplit, "_id"),
  ]);
  return res;
};

export const differentArtistsPer = (
  user: User,
  start: Date,
  end: Date,
  timeSplit = Timesplit.day,
) =>
  InfosModel.aggregate([
    ...basicMatch(user._id, start, end),
    {
      $project: {
        ...getGroupByDateProjection(user.settings.timezone, timeSplit),
        primaryArtistId: 1,
      },
    },
    {
      $group: {
        _id: {
          ...getGroupingByTimeSplit(timeSplit),
          artistId: "$primaryArtistId",
        },
      },
    },
    {
      $group: {
        _id: getGroupingByTimeSplit(timeSplit, "_id"),
        differents: { $sum: 1 },
      },
    },
    ...sortByTimeSplit(timeSplit, "_id"),
  ]);

export const getDayRepartition = async (user: User, start: Date, end: Date) => {
  const res = await InfosModel.aggregate([
    ...basicMatch(user._id, start, end),
    {
      $project: {
        hour: getGroupByDateProjection(user.settings.timezone).hour,
        durationMs: 1,
        id: 1,
      },
    },
    {
      $group: {
        _id: "$hour",
        count: { $sum: getTrackSumType(user, "$durationMs") },
      },
    },
    { $sort: { _id: 1 } },
  ]);
  return res;
};

export const getBestArtistsPer = async (
  user: User,
  start: Date,
  end: Date,
  timeSplit = Timesplit.day,
) => {
  // infos already carries `primaryArtistId` and `durationMs`, so the per-play
  // `tracks` lookup is unnecessary.
  const res = await InfosModel.aggregate([
    ...basicMatch(user._id, start, end),
    {
      $project: {
        ...getGroupByDateProjection(user.settings.timezone, timeSplit),
        primaryArtistId: 1,
        durationMs: 1,
      },
    },
    {
      $group: {
        _id: { ...getGroupingByTimeSplit(timeSplit), art: "$primaryArtistId" },
        count: { $sum: getTrackSumType(user, "$durationMs") },
      },
    },
    { $sort: { count: -1, "_id.art": 1 } },
    {
      $group: {
        _id: getGroupingByTimeSplit(timeSplit, "_id"),
        artists: { $push: "$_id.art" },
        counts: { $push: "$count" },
      },
    },
    {
      $project: {
        _id: 1,
        artists: { $slice: ["$artists", user.settings.nbElements] },
        counts: { $slice: ["$counts", user.settings.nbElements] },
      },
    },
    { $unwind: { path: "$artists", includeArrayIndex: "artIdx" } },
    {
      $lookup: {
        from: "artists",
        localField: "artists",
        foreignField: "id",
        as: "artists",
      },
    },
    { $unwind: "$artists" },
    {
      $group: {
        _id: getGroupingByTimeSplit(timeSplit, "_id"),
        artists: { $push: "$artists" },
        counts: { $push: { $arrayElemAt: ["$counts", "$artIdx"] } },
      },
    },
    ...sortByTimeSplit(timeSplit, "_id"),
  ]);
  return res;
};

export const getBest = (
  itemType: ItemType,
  user: User,
  start: Date,
  end: Date,
  nb: number,
  offset: number,
  metric?: Metric,
) =>
  InfosModel.aggregate([
    ...basicMatch(user._id, start, end),
    {
      $group: {
        _id: itemType.key,
        duration_ms: { $sum: "$durationMs" },
        count: { $sum: 1 },
        trackId: { $first: SONG },
        albumId: { $first: ALBUM },
        primaryArtistId: { $first: "$primaryArtistId" },
        trackIds: { $addToSet: SONG },
      },
    },
    { $addFields: { differents: { $size: "$trackIds" } } },
    {
      $facet: {
        infos: [
          { $sort: { [getTrackSortType(user, metric)]: -1, _id: 1 } },
          { $skip: offset },
          { $limit: nb },
        ],
        computations: [
          {
            $group: {
              _id: null,
              total_duration_ms: { $sum: "$duration_ms" },
              total_count: { $sum: "$count" },
            },
          },
        ],
      },
    },
    { $unwind: "$infos" },
    { $unwind: "$computations" },
    {
      $project: {
        _id: "$infos._id",
        result: { $mergeObjects: ["$infos", "$computations"] },
      },
    },
    {
      $replaceRoot: {
        newRoot: { $mergeObjects: ["$result", { _id: "$_id" }] },
      },
    },
    { $lookup: lightTrackLookupPipeline("trackId") },
    { $unwind: "$track" },
    // A song is shown with the album of its main ID, not with the album of one
    // of its plays.
    ...(itemType.field === "id" ? [{ $set: { albumId: "$track.album" } }] : []),
    { $lookup: lightAlbumLookupPipeline("albumId") },
    { $unwind: "$album" },
    { $lookup: lightArtistLookupPipeline("primaryArtistId", false) },
    { $unwind: "$artist" },
  ]);

export const getBestOfHour = async (
  itemType: ItemType,
  user: User,
  start: Date,
  end: Date,
) => {
  const bestOfHour = await InfosModel.aggregate([
    ...basicMatch(user._id, start, end),
    {
      $group: {
        _id: {
          hour: getGroupByDateProjection(user.settings.timezone).hour,
          itemId: itemType.key,
        },
        total: { $sum: 1 },
      },
    },
    { $sort: { total: -1 } },
    {
      $group: {
        _id: "$_id.hour",
        items: { $push: { itemId: "$_id.itemId", total: "$total" } },
        total: { $sum: "$total" },
      },
    },
    {
      $project: {
        hour: "$_id",
        total: "$total",
        items: { $slice: ["$items", 20] },
      },
    },
    {
      $lookup: {
        from: itemType.collection,
        localField: "items.itemId",
        foreignField: "id",
        pipeline: [
          { $project: { _id: 0, id: 1, name: 1, images: 1, album: 1 } },
        ],
        as: "full_items",
      },
    },
    { $sort: { _id: 1 } },
  ]);
  // Songs have the picture of their album. One query for all hours is faster
  // than a second $lookup.
  const albumIds = bestOfHour.flatMap((hour: any) =>
    hour.full_items.flatMap((item: any) => item.album ?? []),
  );
  const albums = await AlbumModel.find(
    { id: { $in: albumIds } },
    { _id: 0, id: 1, images: 1 },
  ).lean();
  const imagesOf = new Map(albums.map(({ id, images }) => [id, images]));
  bestOfHour.forEach((hour: any) => {
    hour.full_items = Object.fromEntries(
      hour.full_items.map(({ album, ...item }: any) => [
        item.id,
        album ? { ...item, images: imagesOf.get(album) } : item,
      ]),
    );
  });
  return bestOfHour;
};

const SESSION_BREAK_MS = 10 * 60 * 1000;
const SESSION_COUNT = 5;

/** Finds the longest times without a break, from plays sorted by time. */
export function findLongestSessions(
  plays: { played_at: Date; durationMs: number }[],
  count: number,
) {
  const sessions: { start: Date; end: Date; length: number }[] = [];
  let first = plays[0];
  plays.forEach((play, index) => {
    const next = plays[index + 1];
    const pause = next
      ? next.played_at.getTime() - play.played_at.getTime() - play.durationMs
      : Infinity;
    if (first && pause > SESSION_BREAK_MS) {
      const start = first.played_at;
      const end = play.played_at;
      sessions.push({ start, end, length: end.getTime() - start.getTime() });
      first = next;
    }
  });
  return sessions.sort((a, b) => b.length - a.length).slice(0, count);
}

export const getLongestListeningSession = async (
  userId: string,
  start: Date,
  end: Date,
) => {
  // Only the times are needed to find the sessions. This is much faster than
  // window functions in the database over whole plays.
  const [match] = basicMatch(userId, start, end);
  const plays = await InfosModel.collection
    .find<{ played_at: Date; durationMs: number }>(match!.$match, {
      projection: { _id: 0, played_at: 1, durationMs: 1 },
      sort: { played_at: 1 },
    })
    .toArray();

  const sessions = findLongestSessions(plays, SESSION_COUNT);
  return Promise.all(
    sessions.map(async (session) => {
      const stored = await InfosModel.collection
        .find<{
          id: string;
          songId?: string;
          played_at: Date;
          durationMs: number;
        }>(
          {
            ...match!.$match,
            played_at: { $gte: session.start, $lte: session.end },
          },
          {
            projection: {
              _id: 0,
              id: 1,
              songId: 1,
              played_at: 1,
              durationMs: 1,
            },
            sort: { played_at: 1 },
          },
        )
        .toArray();
      const inSession = stored.map(({ songId, ...play }) => ({
        ...play,
        id: songId ?? play.id,
      }));
      // A long session repeats songs, so each song is sent only once.
      const songs = await TrackModel.aggregate([
        { $match: { id: { $in: [...new Set(inSession.map((p) => p.id))] } } },
        { $project: { _id: 0, id: 1, name: 1, album: 1, artists: 1 } },
        { $lookup: lightAlbumLookupPipeline("album") },
        { $set: { album: { $first: "$album" } } },
        { $lookup: lightArtistLookupPipeline("artists") },
        { $set: { artist: { $first: "$artist" } } },
        {
          $project: {
            id: 1,
            name: 1,
            images: "$album.images",
            artist: { id: 1, name: 1 },
          },
        },
      ]);
      return {
        sessionLength: session.length,
        plays: inSession,
        songs: Object.fromEntries(songs.map((song) => [song.id, song])),
      };
    }),
  );
};
