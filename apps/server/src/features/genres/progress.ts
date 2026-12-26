import { Types } from "mongoose";

import {
  ArtistGenresModel,
  ArtistModel,
  InfosModel,
  LibraryItemModel,
  TrackModel,
} from "../../database/Models";
import { describeProgress, Progress } from "../../jobs/progress";
import { HAS_NAME } from "../../spotify/unknownNames";
import { getArtistsToCheck } from "./enrichment";
import { GENRES_JOB } from "./jobs";

/** Measured with 9,700 artists: the databases answer for 100 at once. */
const SECONDS_PER_ARTIST = 0.1;

export interface GenresProgress extends Progress {
  /** It changes when the pages with genres have something new. */
  withGenres: number;
}

/** How many of the artists that the user plays or likes were looked up. */
export async function getGenresProgress(
  userId: string,
): Promise<GenresProgress> {
  const owner = new Types.ObjectId(userId);
  const [played, likedIds] = await Promise.all([
    InfosModel.distinct("primaryArtistId", { owner }),
    LibraryItemModel.distinct("id", { owner, kind: "track", removedAt: null }),
  ]);
  const liked = await TrackModel.distinct("artists", { id: { $in: likedIds } });
  const own = await ArtistModel.distinct("id", {
    id: { $in: [...played, ...liked] },
    name: HAS_NAME,
  });
  const [checked, withGenres] = await Promise.all([
    ArtistGenresModel.distinct("artistId", { artistId: { $in: own } }),
    ArtistGenresModel.countDocuments({
      artistId: { $in: own },
      "genres.0": { $exists: true },
    }),
  ]);
  const known = new Set(checked);
  const open = new Set(own.filter((id) => !known.has(id)));
  const queue = open.size > 0 ? await getArtistsToCheck() : [];
  const progress = await describeProgress({
    job: GENRES_JOB,
    done: checked.length,
    total: own.length,
    ahead: queue.findLastIndex((id) => open.has(id)) + 1,
    secondsEach: SECONDS_PER_ARTIST,
    countSince: (start) =>
      ArtistGenresModel.countDocuments({ checkedAt: { $gte: start } }),
  });
  return { ...progress, withGenres };
}
