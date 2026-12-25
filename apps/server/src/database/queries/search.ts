import { Model } from "mongoose";

import { AlbumModel, ArtistModel, TrackModel } from "../Models";

// More results than a search view shows at once. A short text matches
// thousands of tracks in a complete history.
const MAX_RESULTS = 30;

const escapeRegex = (text: string) =>
  text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Finds the items whose name contains the text, ignoring case. The best
 * matches come first: those with the text near the start, then short names.
 */
async function findIdsByName<T extends { id: string; name: string }>(
  model: Model<T>,
  text: string,
) {
  const regex = escapeRegex(text);
  const found = await model.aggregate<{ id: string }>([
    { $match: { name: { $regex: regex, $options: "i" } } },
    {
      $project: {
        _id: 0,
        id: 1,
        position: {
          $getField: {
            field: "idx",
            input: { $regexFind: { input: "$name", regex, options: "i" } },
          },
        },
        length: { $strLenCP: "$name" },
      },
    },
    { $sort: { position: 1, length: 1, id: 1 } },
    { $limit: MAX_RESULTS },
  ]);
  return found.map(({ id }) => id);
}

function inOrder<T extends { id: string }>(ids: string[], items: T[]) {
  const byId = new Map(items.map((item) => [item.id, item]));
  return ids.flatMap((id) => byId.get(id) ?? []);
}

export async function searchArtist(text: string) {
  const ids = await findIdsByName(ArtistModel, text);
  return inOrder(ids, await ArtistModel.find({ id: { $in: ids } }));
}

export async function searchTrack(text: string) {
  const ids = await findIdsByName(TrackModel, text);
  const tracks = await TrackModel.find({ id: { $in: ids } })
    .populate("full_album")
    .populate("full_artists");
  return inOrder(ids, tracks);
}

export async function searchAlbum(text: string) {
  const ids = await findIdsByName(AlbumModel, text);
  const albums = await AlbumModel.find({ id: { $in: ids } }).populate(
    "full_artists",
  );
  return inOrder(ids, albums);
}
