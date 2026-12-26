import { RadarIdentityModel, RadarProfileModel } from "../../database/Models";
import { RadarIdentity } from "../../database/schemas/radar";
import { describeProgress, Progress } from "../../jobs/progress";
import { getJobTiming } from "../../jobs/scheduler";
import { isWatched } from "./artists";
import { getUserArtists, toObjectId } from "./concerts";
import { getAllWatchedArtists } from "./identities";
import { ARTISTS_JOB, RELEASES_JOB } from "./jobs";

/** Deezer allows about one request per second, and a new artist needs many. */
const SECONDS_PER_ARTIST = 7;

/** Its releases were read, or nobody knows where to read them. */
const isChecked = (identity: RadarIdentity | undefined) =>
  identity !== undefined &&
  (identity.releasesCheckedAt !== undefined ||
    identity.retryAt !== undefined ||
    (identity.checkedAt !== undefined && identity.deezerId === undefined));

/** Whether the watched artists of a new user are not worked out yet. */
export async function isChoosingArtists(userId: string) {
  const [profile, { running }] = await Promise.all([
    RadarProfileModel.exists({ owner: toObjectId(userId) }),
    getJobTiming(ARTISTS_JOB),
  ]);
  return !profile || running;
}

/** How many of the watched artists were checked for new releases once. */
export async function getReleasesProgress(userId: string): Promise<Progress> {
  const { artists, identities } = await getUserArtists(userId);
  const watched = artists.filter(isWatched);
  const done = watched.filter(({ artistId }) =>
    isChecked(identities.get(artistId)),
  ).length;
  return describeProgress({
    job: RELEASES_JOB,
    done,
    total: watched.length,
    ahead: done < watched.length ? await countUnchecked() : 0,
    secondsEach: SECONDS_PER_ARTIST,
    countSince: (start) =>
      RadarIdentityModel.countDocuments({ releasesCheckedAt: { $gte: start } }),
  });
}

/** Of all users: the job sorts them by importance and not by user. */
async function countUnchecked() {
  const all = await getAllWatchedArtists();
  const checked = new Set(
    (await RadarIdentityModel.find().lean<RadarIdentity[]>())
      .filter(isChecked)
      .map(({ artistId }) => artistId),
  );
  return all.filter(({ artistId }) => !checked.has(artistId)).length;
}
