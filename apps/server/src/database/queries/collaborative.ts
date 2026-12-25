import { PipelineStage, Types } from "mongoose";

import { InfosModel } from "../Models";
import { ItemType } from "./stats";
import {
  basicMatchUsers,
  lightAlbumLookupPipeline,
  lightArtistLookupPipeline,
  lightTrackLookupPipeline,
} from "./statsTools";

export enum CollaborativeMode {
  AVERAGE = "average",
  MINIMA = "minima",
}

/**
 * What several users have in common. `percent_<user id>` is the share of the
 * plays of this user that belongs to the item, so that a user who listens a
 * lot does not outweigh the others.
 *
 * The names are looked up after the limit: a lookup for each play takes
 * several seconds with a long history.
 */
const getCollaborativeBest = (
  itemType: ItemType,
  userIds: string[],
  start: Date,
  end: Date,
  mode: CollaborativeMode,
  limit: number,
  lookups: PipelineStage[],
) => {
  const forEachUser = <T>(get: (userId: string) => [string, T]) =>
    Object.fromEntries(userIds.map(get));
  const percents = userIds.map((id) => `$percent_${id}`);

  return InfosModel.aggregate([
    { $match: basicMatchUsers(userIds, start, end) },
    {
      $group: {
        _id: itemType.field,
        ...forEachUser((id) => [
          id,
          {
            $sum: {
              $cond: [{ $eq: ["$owner", new Types.ObjectId(id)] }, 1, 0],
            },
          },
        ]),
      },
    },
    {
      $group: {
        _id: null,
        items: { $push: "$$ROOT" },
        ...forEachUser((id) => [`total_${id}`, { $sum: `$${id}` }]),
      },
    },
    { $unwind: "$items" },
    {
      $project: {
        _id: "$items._id",
        ...forEachUser((id) => [id, `$items.${id}`]),
        ...forEachUser((id) => [`total_${id}`, 1]),
        ...forEachUser((id) => [
          `percent_${id}`,
          {
            // A user may have no plays at all in the interval.
            $cond: [
              { $eq: [`$total_${id}`, 0] },
              0,
              { $divide: [`$items.${id}`, `$total_${id}`] },
            ],
          },
        ]),
      },
    },
    {
      $addFields: {
        average_percents: { $avg: percents },
        minima: { $min: percents },
      },
    },
    {
      $sort: {
        [mode === CollaborativeMode.AVERAGE ? "average_percents" : "minima"]:
          -1,
        _id: 1,
      },
    },
    { $limit: limit },
    ...lookups,
  ]);
};

export const getCollaborativeBestSongs = (
  userIds: string[],
  start: Date,
  end: Date,
  mode: CollaborativeMode,
  limit: number,
) =>
  getCollaborativeBest(ItemType.track, userIds, start, end, mode, limit, [
    { $lookup: lightTrackLookupPipeline("_id") },
    { $unwind: "$track" },
    { $lookup: lightAlbumLookupPipeline() },
    { $unwind: "$album" },
    { $lookup: lightArtistLookupPipeline() },
    { $unwind: "$artist" },
  ]);

export const getCollaborativeBestAlbums = (
  userIds: string[],
  start: Date,
  end: Date,
  mode: CollaborativeMode,
) =>
  getCollaborativeBest(ItemType.album, userIds, start, end, mode, 50, [
    { $lookup: lightAlbumLookupPipeline("_id") },
    { $unwind: "$album" },
    { $lookup: lightArtistLookupPipeline("album.artists") },
    { $unwind: "$artist" },
  ]);

export const getCollaborativeBestArtists = (
  userIds: string[],
  start: Date,
  end: Date,
  mode: CollaborativeMode,
) =>
  getCollaborativeBest(ItemType.artist, userIds, start, end, mode, 50, [
    { $lookup: lightArtistLookupPipeline("_id", false) },
    { $unwind: "$artist" },
  ]);
