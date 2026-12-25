import { escapeRegex } from "../../tools/misc";
import { AlbumModel, InfosModel, TrackModel, UserModel } from "../Models";
import { Album } from "../schemas/album";
import { Infos } from "../schemas/info";
import { Track } from "../schemas/track";

export const getAdminUser = () => UserModel.findOne({ admin: true });

export const getInfosWithoutTracks = () =>
  InfosModel.aggregate<Infos>([
    {
      $lookup: {
        from: "tracks",
        as: "full_track",
        localField: "id",
        foreignField: "id",
      },
    },
    { $unwind: { path: "$full_track", preserveNullAndEmptyArrays: true } },
    { $match: { full_track: null } },
  ]);

export const getTracksWithoutAlbum = () =>
  TrackModel.aggregate<Track>([
    {
      $lookup: {
        from: "albums",
        as: "full_album",
        localField: "album",
        foreignField: "id",
      },
    },
    { $unwind: { path: "$full_album", preserveNullAndEmptyArrays: true } },
    { $match: { full_album: null } },
  ]);

export const getAlbumsWithoutArtist = () =>
  AlbumModel.aggregate<Album & { index: number }>([
    {
      $lookup: {
        from: "artists",
        as: "full_artists",
        localField: "artists",
        foreignField: "id",
      },
    },
    {
      $unwind: {
        path: "$full_artists",
        preserveNullAndEmptyArrays: true,
        includeArrayIndex: "index",
      },
    },
    { $match: { full_artists: null } },
  ]);

const SEARCH_LIMIT = 20;

/**
 * Finds names that contain the text. Names that start with it come first,
 * then short names, because they match best.
 */
export const searchByName = (text: string) => {
  const pattern = escapeRegex(text);
  return [
    { $match: { name: { $regex: pattern, $options: "i" } } },
    {
      $addFields: {
        starts: {
          $regexMatch: { input: "$name", regex: `^${pattern}`, options: "i" },
        },
        length: { $strLenCP: "$name" },
      },
    },
    { $sort: { starts: -1 as const, length: 1 as const, id: 1 as const } },
    { $limit: SEARCH_LIMIT },
    { $project: { starts: 0, length: 0 } },
  ];
};
