import { ArtistModel } from "../Models";

export const getArtists = (artistIds: string[]) =>
  ArtistModel.find({ id: { $in: artistIds } });
