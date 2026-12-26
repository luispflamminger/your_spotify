import { registerJob, requestJob } from "../../jobs/scheduler";
import { mergeKnownNames } from "../../spotify/catalog";
import { DUPLICATES_JOB } from "../duplicates";
import { addMissingImages } from "./images";
import { lookUpProvisionalTracks } from "./lookups";

export const METADATA_JOB = "metadata";

const HOUR_MS = 60 * 60 * 1000;
// One request per second each, so a run takes at most 15 minutes.
const ARTIST_PICTURES_PER_RUN = 300;
const ALBUM_COVERS_PER_RUN = 600;

async function completeMetadata() {
  await mergeKnownNames();
  let completed = 0;
  let lookupError: unknown;
  try {
    completed = await lookUpProvisionalTracks();
  } catch (e) {
    // The images do not need the Web API.
    lookupError = e;
  }
  if (completed > 0) {
    // Real albums and durations can join or part songs.
    requestJob(DUPLICATES_JOB);
  }
  const { pictures, covers } = await addMissingImages(
    ARTIST_PICTURES_PER_RUN,
    ALBUM_COVERS_PER_RUN,
  );
  if (lookupError) {
    throw lookupError;
  }
  return `${completed} tracks, ${covers} covers, ${pictures} artist pictures`;
}

export function registerMetadataJobs() {
  registerJob({
    name: METADATA_JOB,
    description:
      "Completes imported tracks with data from Spotify, and adds missing covers and artist pictures",
    everyMs: HOUR_MS,
    run: completeMetadata,
  });
}
