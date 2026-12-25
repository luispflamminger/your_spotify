import { MongoServerSelectionError } from "mongodb";

import { getUser, getUserCount } from "../database";
import { RecentlyPlayedTrack } from "../database/schemas/track";
import { User } from "../database/schemas/user";
import { HttpError } from "../tools/apis/queueHttpClient";
import { SpotifyAPI } from "../tools/apis/spotifyApi";
import { logger } from "../tools/logger";
import { retryPromise, wait } from "../tools/misc";
import { addArtistPictures } from "./artwork";
import { hasSpotifyId } from "./catalog";
import { storeIterationOfLoop } from "./dbTools";

const RETRY = 10;

const loop = async (user: User) => {
  logger.info(`[${user.username}]: refreshing...`);

  if (!user.accessToken) {
    logger.error(
      `User ${user.username} has not access token, please relog to Spotify`,
    );
    return;
  }

  const url = `/me/player/recently-played?after=${user.lastTimestamp - 1000 * 60 * 60 * 2}`;
  const spotifyApi = new SpotifyAPI(user._id.toString());

  const items: RecentlyPlayedTrack[] = [];
  let nextUrl = url;

  do {
    const response = await retryPromise(
      () => spotifyApi.raw(nextUrl),
      RETRY,
      30,
    );
    const { data } = response;
    // Local files have no Spotify IDs, so they cannot be stored.
    items.push(
      ...(data.items as RecentlyPlayedTrack[]).filter((item) =>
        hasSpotifyId(item.track),
      ),
    );
    nextUrl = data.next;
  } while (nextUrl);

  const lastTimestamp = Date.now();

  if (items.length === 0) {
    logger.info(`[${user.username}]: no new music`);
    return;
  }

  const { plays, newArtistIds } = await storeIterationOfLoop(
    user._id.toString(),
    lastTimestamp,
    items,
  );
  logger.info(`[${user.username}]: ${plays} plays`);
  await addArtistPictures(newArtistIds);
};

// Recently played has a Spotify quota too: polling every two minutes used it
// up. Spotify returns the last 50 plays, about 2.5 hours of music, so this
// can be much longer without losing plays.
const WAIT_MS = 10 * 60 * 1000;

export const dbLoop = async () => {
  // return;

  while (true) {
    try {
      const nbUsers = await getUserCount();
      logger.info(`[DbLoop] starting for ${nbUsers} users`);
      for (let i = 0; i < nbUsers; i += 1) {
        const users = await getUser(i);
        for (const us of users) {
          try {
            await loop(us);
          } catch (error) {
            logger.error(`[${us.username}]: Error during refresh`, error);
            if (error instanceof HttpError) {
              logger.info("Response of failed request", error.message);
              continue;
            }
            logger.info(
              "There appears to be issues with either your internet connection or Spotify",
            );
          }
        }
      }
    } catch (error) {
      logger.error(error);
      if (error instanceof MongoServerSelectionError) {
        logger.error("Exiting because mongo is unreachable");
        process.exit(1);
      }
    }
    await wait(WAIT_MS);
  }
};
