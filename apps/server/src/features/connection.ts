import { UserModel } from "../database/Models";
import { registerJob } from "../jobs/scheduler";
import { logger } from "../tools/logger";
import {
  CONNECTION_FIELDS,
  CONNECTION_JOB,
  describeConnection,
  SpotifyConnection,
} from "../tools/oauth/connection";
import { sendMessage } from "./radar/notifications";

const HOUR_MS = 60 * 60 * 1000;
const LINK = "/settings/account";

const dayFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "long",
  timeZone: "UTC",
});

/** The message for the user, or undefined if there is nothing to do. */
function createMessage({
  state,
  expiresAt,
  latest,
  lostAt,
}: SpotifyConnection) {
  if (state === "expiring" && expiresAt) {
    return {
      kind: "connection.expiring",
      title: `Your Spotify connection ends ${latest ? "by" : "on"} ${dayFormat.format(expiresAt)}`,
      detail: [
        "Spotify ends each connection 6 months after the sign-in. Sign in again before that, or new plays are not recorded.",
        ...(latest
          ? ["The app does not know your last sign-in, so it can end earlier."]
          : []),
      ].join(" "),
      link: LINK,
      dedupeKey: `connection.expiring:${expiresAt.toISOString().slice(0, 10)}`,
    };
  }
  if (state === "lost" && lostAt) {
    return {
      kind: "connection.lost",
      title: "The connection to Spotify has ended",
      detail: "New plays are not recorded until you sign in to Spotify again.",
      link: LINK,
      dedupeKey: `connection.lost:${lostAt.getTime()}`,
    };
  }
  return undefined;
}

/** Tells each user once before the connection ends, and once after it. */
export async function checkConnections(now = new Date()) {
  // Nobody knows when these users signed in. The day on which the server sees
  // them for the first time is the latest possible one.
  await UserModel.updateMany(
    {
      refreshToken: { $nin: [null, ""] },
      authorizedAt: null,
      authorizedBefore: null,
    },
    { $set: { authorizedBefore: now } },
  );
  const users = await UserModel.find(
    {},
    { username: 1, ...CONNECTION_FIELDS },
  ).lean();
  const counts = { ok: 0, expiring: 0, lost: 0 };
  for (const user of users) {
    const connection = describeConnection(user, now);
    counts[connection.state] += 1;
    const message = createMessage(connection);
    try {
      if (message) {
        await sendMessage(user._id.toString(), message);
      }
    } catch (e) {
      logger.error(`Could not tell ${user.username} about the connection`, e);
    }
  }
  return `${counts.ok} connected, ${counts.expiring} end soon, ${counts.lost} need a new sign-in`;
}

export function registerConnectionJobs() {
  registerJob({
    name: CONNECTION_JOB,
    description: "Checks how long Spotify allows the connection",
    everyMs: HOUR_MS,
    run: () => checkConnections(),
  });
}
