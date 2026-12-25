import { InfosModel } from "../Models";
import { Infos } from "../schemas/info";
import { ItemType } from "./stats";

/**
 * The main ID of an item and all IDs that count as it, whichever of them is
 * given. Matching plays by this list can use the index on the ID.
 */
export async function getSameIds({ field, mainField }: ItemType, id: string) {
  if (!mainField) {
    return { main: id, ids: [id] };
  }
  const marked = await InfosModel.findOne(
    { [field]: id, [mainField]: { $exists: true } },
    { _id: 0, [mainField]: 1 },
  ).lean();
  const main = marked?.[mainField] ?? id;
  const others = await InfosModel.distinct(field, { [mainField]: main });
  return { main, ids: [...new Set([main, ...others])] };
}

/** The main IDs that plays of these IDs have already. */
async function readMainIds(
  field: "id" | "albumId",
  mainField: "songId" | "releaseId",
  ids: string[],
) {
  const found = await InfosModel.aggregate<{ _id: string; main: string }>([
    { $match: { [field]: { $in: ids }, [mainField]: { $exists: true } } },
    { $group: { _id: `$${field}`, main: { $first: `$${mainField}` } } },
  ]);
  return new Map(found.map(({ _id, main }) => [_id, main]));
}

/**
 * Gives new plays the main IDs of the older ones, so that they count together
 * before the next run of the duplicates job.
 */
export async function withMainIds<T extends Pick<Infos, "id" | "albumId">>(
  plays: T[],
) {
  const [songs, albums] = await Promise.all([
    readMainIds(
      "id",
      "songId",
      plays.map((play) => play.id),
    ),
    readMainIds(
      "albumId",
      "releaseId",
      plays.map((play) => play.albumId),
    ),
  ]);
  return plays.map((play) => {
    const songId = songs.get(play.id);
    const releaseId = albums.get(play.albumId);
    return {
      ...play,
      ...(songId ? { songId } : {}),
      ...(releaseId ? { releaseId } : {}),
    };
  });
}
