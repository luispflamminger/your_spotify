import { ArtistModel } from "../Models";
import { SpotifyImage } from "../schemas/types";
import { searchByName } from "./tools";

export const getArtists = (artistIds: string[]) =>
  ArtistModel.find({ id: { $in: artistIds } });

const WITHOUT_PICTURE = { "images.0": { $exists: false } };

export const getArtistIdsWithoutPicture = (): Promise<string[]> =>
  ArtistModel.distinct("id", WITHOUT_PICTURE).exec();

export const setMissingArtistPicture = (id: string, images: SpotifyImage[]) =>
  ArtistModel.updateOne({ id, ...WITHOUT_PICTURE }, { $set: { images } });

export const searchArtist = (str: string) =>
  ArtistModel.aggregate(searchByName(str));
