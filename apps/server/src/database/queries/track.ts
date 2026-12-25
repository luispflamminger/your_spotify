import { InfosModel, TrackModel } from "../Models";
import { searchByName } from "./tools";

export const getTracks = (tracksId: string[]) =>
  TrackModel.find({ id: { $in: tracksId } });

export const searchTrack = (str: string) =>
  TrackModel.aggregate([
    ...searchByName(str),
    {
      $lookup: {
        from: "albums",
        localField: "album",
        foreignField: "id",
        as: "full_album",
      },
    },
    { $unwind: "$full_album" },
    {
      $lookup: {
        from: "artists",
        localField: "artists",
        foreignField: "id",
        as: "full_artists",
      },
    },
  ]);

export const getTrackBySpotifyId = (id: string) => TrackModel.findOne({ id });

export const checkBlacklistConsistency = () =>
  InfosModel.updateMany(
    { blacklistedBy: { $size: 0 } },
    { $unset: { blacklistedBy: 1 } },
  );

export const unblacklistByArtist = async (userId: string, artistId: string) => {
  const tracks = await TrackModel.find({ "artists.0": artistId });
  const trackIds = tracks.map((t) => t.id);
  await InfosModel.updateMany(
    {
      owner: userId,
      id: { $in: trackIds },
      blacklistedBy: { $elemMatch: { $eq: "artist" } },
    },
    { $pull: { blacklistedBy: "artist" } },
  );
  await InfosModel.updateMany(
    { owner: userId, blacklistedBy: { $size: 0 } },
    { $unset: { blacklistedBy: 1 } },
  );
};

export const blacklistByArtist = async (userId: string, artistId: string) => {
  const tracks = await TrackModel.find({ "artists.0": artistId });
  const trackIds = tracks.map((t) => t.id);
  return InfosModel.updateMany(
    { owner: userId, id: { $in: trackIds } },
    { $addToSet: { blacklistedBy: "artist" } },
  );
};
