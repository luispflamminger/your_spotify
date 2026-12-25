import { Model, Types } from "mongoose";

import { NoResult } from "../../tools/errors/Database";
import {
  ActivityModel,
  AlbumModel,
  ArtistModel,
  FeatureSettingsModel,
  ImporterStateModel,
  InfosModel,
  LibraryBacklogModel,
  LibraryDismissalModel,
  LibraryItemModel,
  LibraryPlaylistModel,
  LibraryStateModel,
  RadarArtistModel,
  RadarMarkModel,
  RadarProfileModel,
  RecapModel,
  SkipModel,
  SmartPlaylistModel,
  SortingPlaylistModel,
  SortingSuggestionModel,
  TrackModel,
  UserModel,
} from "../Models";
import { Infos } from "../schemas/info";
import { User } from "../schemas/user";
import { withMainIds } from "./duplicates";

export const getUserFromField = async <F extends keyof User>(
  field: F,
  value: User[F],
  includeTokens: boolean,
  crash = true,
) => {
  const user = UserModel.findOne(
    { [field]: value },
    includeTokens ? "-tracks" : "-tracks -accessToken -refreshToken",
  );

  if (!user && crash) {
    throw new NoResult();
  }
  return user;
};

export const getAllUsers = (includeTokens: boolean) =>
  UserModel.find(
    {},
    includeTokens ? "-tracks" : "-tracks -accessToken -refreshToken",
  );

export const createUser = (
  username: string,
  spotifyId: string,
  admin: boolean,
) =>
  UserModel.create({
    username,
    admin,
    spotifyId,
    accessToken: "",
    refreshToken: "",
    expiresIn: 0,
    // Set last timestamp to yesterday so that we already have a pull of tracks
    lastTimestamp: Date.now() - 1000 * 60 * 60 * 24,
    settings: {
      historyLine: false,
      preferredStatsPeriod: "month",
      nbElements: 10,
      metricUsed: "number",
      dateFormat: "default",
    },
  });

export const storeInUser = <F extends keyof User>(
  field: F,
  value: User[F],
  infos: Partial<User>,
) =>
  UserModel.findOneAndUpdate({ [field]: value }, infos, {
    returnDocument: "after",
  });

export const storeFirstListenedAtIfLess = async (
  userId: string,
  playedAt: Date,
) => {
  await UserModel.updateOne(
    { _id: new Types.ObjectId(userId) },
    { $min: { firstListenedAt: playedAt } },
  );
};

export const changeSetting = <F extends keyof User>(
  field: F,
  value: User[F],
  infos: Partial<User["settings"]>,
) => {
  const toSet: Record<string, any> = {};
  const toUnset: Record<string, any> = {};
  Object.keys(infos).forEach((key) => {
    const finalValue = infos[key as keyof typeof infos];
    if (finalValue === undefined) {
      toUnset[`settings.${key}`] = 1;
    } else {
      toSet[`settings.${key}`] = finalValue;
    }
  });
  return UserModel.findOneAndUpdate(
    { [field]: value },
    { $set: toSet, $unset: toUnset },
    { returnDocument: "after" },
  );
};

export const addPlays = async (id: string, infos: Omit<Infos, "owner">[]) => {
  const owner = new Types.ObjectId(id);
  const plays = await withMainIds(infos);
  await InfosModel.insertMany(plays.map((info) => ({ ...info, owner })));
};

export const getCloseTrackId = async (
  userId: string,
  trackId: string,
  date: Date,
  secondsPlusMinus: number,
) => {
  const startDate = new Date(date.getTime());
  const endDate = new Date(date.getTime());
  startDate.setSeconds(startDate.getSeconds() - secondsPlusMinus);
  endDate.setSeconds(endDate.getSeconds() + secondsPlusMinus);
  return InfosModel.find({
    owner: userId,
    id: trackId,
    played_at: { $gt: startDate, $lt: endDate },
  });
};

export const getUserInfoCount = async (userId: string) => {
  return InfosModel.countDocuments({ owner: new Types.ObjectId(userId) });
};

export const getPossibleDuplicates = async (
  userId: string,
  secondsPlusMinus: number,
  count: number,
  offset: number,
) => {
  return InfosModel.aggregate([
    { $match: { owner: new Types.ObjectId(userId) } },
    { $sort: { played_at: 1 } },
    { $skip: offset },
    { $limit: count },
    { $group: { _id: "$id", infos: { $push: "$$ROOT" } } },
    {
      $addFields: {
        a: {
          $reduce: {
            input: "$infos",
            initialValue: { duplicates: [] },
            in: {
              last: "$$this",
              duplicates: {
                $concatArrays: [
                  "$$value.duplicates",
                  {
                    $cond: {
                      if: {
                        $and: [
                          { $gt: ["$$value.last.played_at", null] },
                          {
                            $lt: [
                              {
                                $subtract: [
                                  "$$this.played_at",
                                  "$$value.last.played_at",
                                ],
                              },
                              secondsPlusMinus * 1000,
                            ],
                          },
                        ],
                      },
                      then: [
                        [
                          "$$value.last",
                          "$$this",
                          {
                            $subtract: [
                              "$$this.played_at",
                              "$$value.last.played_at",
                            ],
                          },
                        ],
                      ],
                      else: [],
                    },
                  },
                ],
              },
            },
          },
        },
      },
    },
    {
      $project: {
        duplicates: "$a.duplicates",
        hasDuplicates: {
          $cond: [{ $gt: [{ $size: "$a.duplicates" }, 0] }, true, false],
        },
      },
    },
    { $match: { hasDuplicates: true } },
  ]);
};

export const getSongs = async (
  userId: string,
  offset: number,
  number: number,
  inter?: { start: Date; end: Date },
) =>
  InfosModel.aggregate([
    {
      $match: {
        owner: new Types.ObjectId(userId),
        ...(inter
          ? { played_at: { $gt: inter.start, $lt: inter.end } }
          : undefined),
        blacklistedBy: { $exists: 0 },
      },
    },
    { $sort: { played_at: -1 } },
    {
      $lookup: {
        from: "tracks",
        localField: "id",
        foreignField: "id",
        as: "track",
      },
    },
    { $unwind: "$track" },
    { $skip: offset },
    { $limit: number },
    {
      $lookup: {
        from: "albums",
        localField: "track.album",
        foreignField: "id",
        as: "track.full_album",
      },
    },
    {
      $unwind: { path: "$track.full_album", preserveNullAndEmptyArrays: true },
    },
    {
      $lookup: {
        from: "artists",
        localField: "track.artists",
        foreignField: "id",
        as: "track.full_artists",
      },
    },
  ]);

export const getUserCount = () => UserModel.countDocuments();
export const getUser = (nb: number) =>
  UserModel.find().sort({ _id: "asc" }).skip(nb).limit(1);

export const deleteAllInfosFromUserId = async (userId: string) => {
  await InfosModel.deleteMany({ owner: userId });
  await SkipModel.deleteMany({ owner: userId });
};
export const deleteUser = (userId: string) =>
  UserModel.findByIdAndDelete(userId);

/** Tracks that the library of a user needs, also when nobody played them. */
const getLibraryTrackIds = async () => {
  const [liked, inPlaylists, savedAlbums] = await Promise.all([
    LibraryItemModel.distinct("id", { kind: "track" }),
    LibraryPlaylistModel.distinct("items.id"),
    LibraryItemModel.distinct("id", { kind: "album" }),
  ]);
  const onSavedAlbums = await TrackModel.distinct("id", {
    album: { $in: savedAlbums },
  });
  return [...new Set([...liked, ...inPlaylists, ...onSavedAlbums])];
};

export const deleteAllLibraryData = (owner: string) =>
  Promise.all(
    [
      LibraryItemModel,
      LibraryPlaylistModel,
      LibraryStateModel,
      LibraryDismissalModel,
      LibraryBacklogModel,
    ].map((model: Model<any>) =>
      model.deleteMany({ owner: new Types.ObjectId(owner) }),
    ),
  );

export const deleteAllRadarData = (owner: string) =>
  Promise.all(
    [RadarArtistModel, RadarMarkModel, RadarProfileModel].map(
      (model: Model<any>) =>
        model.deleteMany({ owner: new Types.ObjectId(owner) }),
    ),
  );

/** What the other features store for a user. */
export const deleteAllFeatureData = async (user: string) => {
  const owner = new Types.ObjectId(user);
  await Promise.all(
    [
      ActivityModel,
      FeatureSettingsModel,
      RecapModel,
      SmartPlaylistModel,
      SortingPlaylistModel,
      SortingSuggestionModel,
    ].map((model: Model<any>) => model.deleteMany({ owner })),
  );
  await ImporterStateModel.deleteMany({ user: owner });
};

/** Deletes the tracks without plays, and the albums and artists without tracks. */
export const deleteAllOrphanTracks = async () => {
  const usedTracks = [
    ...(await InfosModel.distinct("id")),
    ...(await SkipModel.distinct("id")),
    ...(await getLibraryTrackIds()),
    // Statistics show a song under its main ID.
    ...(await InfosModel.distinct("songId")),
  ];
  await TrackModel.deleteMany({ id: { $nin: usedTracks } });

  const usedAlbums = [
    ...(await TrackModel.distinct("album")),
    ...(await InfosModel.distinct("releaseId")),
  ];
  await AlbumModel.deleteMany({ id: { $nin: usedAlbums } });

  const usedArtists = [
    ...(await TrackModel.distinct("artists")),
    ...(await AlbumModel.distinct("artists")),
    ...(await LibraryItemModel.distinct("id", { kind: "artist" })),
  ];
  await ArtistModel.deleteMany({ id: { $nin: usedArtists } });
};

export const getFirstInfo = async (userId: string) => {
  const infos = await InfosModel.find({ owner: userId })
    .sort({ played_at: "asc" })
    .limit(1);
  return infos[0];
};

export const getAllAdmins = () => UserModel.find({ admin: true });

export const setUserAdmin = (userId: string, admin: boolean) =>
  UserModel.findByIdAndUpdate(userId, { admin });

export const setUserPublicToken = (userId: string, token: string | null) =>
  UserModel.findByIdAndUpdate(userId, { publicToken: token });

export const blacklistArtist = (userId: string, artistId: string) =>
  UserModel.findByIdAndUpdate(userId, {
    $push: { "settings.blacklistedArtists": artistId },
  });

export const unblacklistArtist = (userId: string, artistId: string) =>
  UserModel.findByIdAndUpdate(userId, {
    $pull: { "settings.blacklistedArtists": artistId },
  });

export const deleteInfos = (infoIds: string[]) =>
  InfosModel.deleteMany({
    _id: { $in: infoIds.map((id) => new Types.ObjectId(id)) },
  });
