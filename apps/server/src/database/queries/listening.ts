import { Types } from "mongoose";

import { getWithDefault } from "../../tools/env";
import { InfosModel } from "../Models";
import { User } from "../schemas/user";
import { getSameIds } from "./duplicates";
import { ItemType } from "./stats";
import { basicMatch, getTrackSortType, Metric } from "./statsTools";

const getTimezone = (user: User) =>
  user.settings.timezone ?? getWithDefault("TIMEZONE", "Europe/Paris");

// Plays of blacklisted artists count here: the user asked for this one item.
const matchItem = (itemType: ItemType, user: User, ids: string[]) => ({
  $match: { owner: user._id, [itemType.field]: { $in: ids } },
});

const sums = { count: { $sum: 1 }, duration_ms: { $sum: "$durationMs" } };

/** The track of a play with its album and artists, for a list of plays. */
const lookupTrack = [
  {
    $lookup: {
      from: "tracks",
      localField: "id",
      foreignField: "id",
      as: "track",
    },
  },
  { $unwind: "$track" },
  {
    $lookup: {
      from: "albums",
      localField: "track.album",
      foreignField: "id",
      as: "track.full_album",
    },
  },
  { $unwind: { path: "$track.full_album", preserveNullAndEmptyArrays: true } },
  {
    $lookup: {
      from: "artists",
      localField: "track.artists",
      foreignField: "id",
      as: "track.full_artists",
    },
  },
];

const getPlaysOf = (
  itemType: ItemType,
  user: User,
  ids: string[],
  order: "first" | "last",
  count: number,
) =>
  InfosModel.aggregate([
    matchItem(itemType, user, ids),
    { $sort: { played_at: order === "first" ? 1 : -1 } },
    { $limit: count },
    ...lookupTrack,
  ]);

export interface Sums {
  count: number;
  duration_ms: number;
}

interface Habits {
  total: Sums & { songs: number };
  months: (Sums & { _id: { year: number; month: number } })[];
  /** Weekdays from 1 (Monday) to 7, hours from 0 to 23. */
  hours: (Sums & { _id: { weekday: number; hour: number } })[];
}

/**
 * When the user played one artist, album or song, over the whole time. Null
 * without any play.
 */
export async function getListeningOf(
  itemType: ItemType,
  user: User,
  itemId: string,
  recentCount = 10,
) {
  const date = { date: "$played_at", timezone: getTimezone(user) };
  const { ids } = await getSameIds(itemType, itemId);
  const [[habits], [first], recent] = await Promise.all([
    InfosModel.aggregate<{
      total: Habits["total"][];
      months: Habits["months"];
      hours: Habits["hours"];
    }>([
      matchItem(itemType, user, ids),
      {
        $project: {
          song: ItemType.track.key,
          durationMs: 1,
          year: { $year: date },
          month: { $month: date },
          weekday: { $isoDayOfWeek: date },
          hour: { $hour: date },
        },
      },
      {
        $facet: {
          total: [
            { $group: { _id: null, ...sums, ids: { $addToSet: "$song" } } },
            {
              $project: {
                _id: 0,
                count: 1,
                duration_ms: 1,
                songs: { $size: "$ids" },
              },
            },
          ],
          months: [
            { $group: { _id: { year: "$year", month: "$month" }, ...sums } },
            { $sort: { "_id.year": 1, "_id.month": 1 } },
          ],
          hours: [
            {
              $group: { _id: { weekday: "$weekday", hour: "$hour" }, ...sums },
            },
            { $sort: { "_id.weekday": 1, "_id.hour": 1 } },
          ],
        },
      },
    ]),
    getPlaysOf(itemType, user, ids, "first", 1),
    getPlaysOf(itemType, user, ids, "last", recentCount),
  ]);

  const total = habits?.total[0];
  if (!habits || !total) {
    return null;
  }
  return { total, months: habits.months, hours: habits.hours, first, recent };
}

/** Songs or albums of one artist or album, most played first. */
export const getMostListenedOf = async (
  itemType: ItemType,
  user: User,
  itemId: string,
  what: "track" | "album",
  count: number,
) => {
  const { key, collection } = ItemType[what];
  const { ids } = await getSameIds(itemType, itemId);
  return InfosModel.aggregate([
    matchItem(itemType, user, ids),
    { $group: { _id: key, ...sums } },
    { $sort: { count: -1, _id: 1 } },
    { $limit: count },
    {
      $lookup: {
        from: collection,
        localField: "_id",
        foreignField: "id",
        as: what,
      },
    },
    { $unwind: `$${what}` },
    ...(what === "track"
      ? [
          {
            $lookup: {
              from: "albums",
              localField: "track.album",
              foreignField: "id",
              as: "track.album",
            },
          },
          { $unwind: "$track.album" },
        ]
      : []),
  ]);
};

const NEIGHBOURS = 5;

/**
 * The place of an item among all items of its type, by number of plays, with
 * the items around it. Null when the user never played it.
 */
export async function getRankOf(
  itemType: ItemType,
  user: User,
  itemId: string,
) {
  const { main } = await getSameIds(itemType, itemId);
  const [ranking] = await InfosModel.aggregate<{
    ids: string[];
    counts: number[];
  }>([
    { $match: { owner: user._id } },
    { $group: { _id: itemType.key, count: { $sum: 1 } } },
    { $sort: { count: -1, _id: 1 } },
    {
      $group: {
        _id: null,
        ids: { $push: "$_id" },
        counts: { $push: "$count" },
      },
    },
  ]);
  const index = ranking?.ids.indexOf(main) ?? -1;
  if (!ranking || index < 0) {
    return null;
  }
  const size = ranking.ids.length;
  const from = Math.max(0, Math.min(index - 2, size - NEIGHBOURS));
  const ids = ranking.ids.slice(from, from + NEIGHBOURS);
  const items = await InfosModel.db
    .collection(itemType.collection)
    .aggregate<{ id: string; name: string; images?: unknown[] }>([
      { $match: { id: { $in: ids } } },
      // Songs have the picture of their album.
      {
        $lookup: {
          from: "albums",
          localField: "album",
          foreignField: "id",
          as: "album",
        },
      },
      {
        $project: {
          _id: 0,
          id: 1,
          name: 1,
          images: { $ifNull: ["$images", { $first: "$album.images" }] },
        },
      },
    ])
    .toArray();
  const byId = new Map(items.map((item) => [item.id, item]));
  return {
    rank: index + 1,
    total: size,
    neighbours: ids.map((id, position) => ({
      // The page marks itself by the ID of its address.
      id: id === main ? itemId : id,
      name: byId.get(id)?.name ?? "Unknown",
      images: byId.get(id)?.images ?? [],
      rank: from + position + 1,
      count: ranking.counts[from + position]!,
    })),
  };
}

/** Places of some items in the ranking of a time range. */
export async function getRanks(
  itemType: ItemType,
  user: User,
  start: Date,
  end: Date,
  ids: string[],
  metric?: Metric,
) {
  const [ranking] = await InfosModel.aggregate<{ ids: string[] }>([
    ...basicMatch(user._id, start, end),
    { $group: { _id: itemType.key, ...sums } },
    { $sort: { [getTrackSortType(user, metric)]: -1, _id: 1 } },
    { $group: { _id: null, ids: { $push: "$_id" } } },
  ]);
  const places = new Map(ranking?.ids.map((id, index) => [id, index + 1]));
  const mains = await Promise.all(ids.map((id) => getSameIds(itemType, id)));
  return {
    total: places.size,
    ranks: Object.fromEntries(
      ids.flatMap((id, index) => {
        const place = places.get(mains[index]!.main);
        return place ? [[id, place]] : [];
      }),
    ),
  };
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Plays before `end`, newest first, and the totals of the days they belong
 * to. The timezone decides where a day ends; it is the one that the page uses
 * to show the times.
 */
export async function getHistory(
  userId: string,
  {
    start,
    end,
    offset,
    number,
    timezone,
  }: {
    start: Date;
    end: Date;
    /** Skips plays with the same time as the last one of the page before. */
    offset: number;
    number: number;
    timezone: string;
  },
) {
  const day = {
    $dateToString: { date: "$played_at", format: "%Y-%m-%d", timezone },
  };
  const plays = await InfosModel.aggregate<{ played_at: Date; day: string }>([
    ...basicMatch(userId, start, end),
    { $sort: { played_at: -1 } },
    { $skip: offset },
    { $limit: number },
    { $addFields: { day } },
    ...lookupTrack,
  ]);
  const first = plays.at(0);
  const last = plays.at(-1);
  if (!first || !last) {
    return { plays, days: [] };
  }
  const days = await InfosModel.aggregate<Sums & { _id: string }>([
    {
      $match: {
        owner: new Types.ObjectId(userId),
        blacklistedBy: { $exists: 0 },
        // Wide enough for the whole first and last day.
        played_at: {
          $gt: new Date(last.played_at.getTime() - DAY_MS),
          $lt: new Date(first.played_at.getTime() + DAY_MS),
        },
      },
    },
    { $group: { _id: day, ...sums } },
    { $match: { _id: { $gte: last.day, $lte: first.day } } },
    { $sort: { _id: -1 } },
  ]);
  return { plays, days };
}
