import { AlbumModel } from "../Models";
import { searchByName } from "./tools";

export const getAlbums = (albumsId: string[]) =>
  AlbumModel.find({ id: { $in: albumsId } });

export const searchAlbum = (str: string) =>
  AlbumModel.aggregate([
    ...searchByName(str),
    {
      $lookup: {
        from: "artists",
        localField: "artists",
        foreignField: "id",
        as: "full_artists",
      },
    },
  ]);
