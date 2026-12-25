import { Types } from "mongoose";

import { UserModel } from "../../database/Models";
import { User } from "../../database/schemas/user";
import { requestJob } from "../../jobs/scheduler";
import { YourSpotifyError } from "../errors/error";
import { logger } from "../logger";
import { InvalidGrantError, spotifyProvider } from "./Provider";

/**
 * Spotify ends each connection 6 months after the user signed in. A refresh
 * of the token does not extend this, only a new sign-in does:
 * https://developer.spotify.com/blog/2026-06-18-refresh-token-expiration
 */
const CONNECTION_MONTHS = 6;
const WARNING_MS = 14 * 24 * 60 * 60 * 1000;
/** Refresh a token that expires so soon. */
const TOKEN_MARGIN_MS = 2 * 60 * 1000;

export const CONNECTION_JOB = "connection";

/** Only a new sign-in at Spotify helps, so there is no use in a retry. */
export class SpotifyConnectionError extends YourSpotifyError {
  type = "CONFLICT" as const;
  code = "SPOTIFY_CONNECTION_LOST";

  constructor() {
    super("The connection to Spotify has ended. Sign in to Spotify again");
  }
}

/**
 * The users whose Spotify account the server can use, admins first. All work
 * in the background is only for them.
 */
export const getConnectedUsers = () =>
  UserModel.find(
    { refreshToken: { $nin: [null, ""] } },
    { _id: 1, username: 1, lastTimestamp: 1 },
  )
    .sort({ admin: -1, _id: 1 })
    .lean();

/** Stores the tokens of a sign-in, which starts a new connection. */
export const storeSignIn = (userId: Types.ObjectId, tokens: Partial<User>) =>
  UserModel.updateOne(
    { _id: userId },
    {
      $set: { ...tokens, authorizedAt: new Date() },
      $unset: { authorizedBefore: 1, connectionLostAt: 1 },
    },
  );

async function readAccessToken(userId: string): Promise<string> {
  const user = await UserModel.findById(userId, {
    username: 1,
    accessToken: 1,
    refreshToken: 1,
    expiresIn: 1,
  }).lean();
  if (!user) {
    throw new Error("User not found");
  }
  const { accessToken, refreshToken, expiresIn } = user;
  if (accessToken && Date.now() <= expiresIn - TOKEN_MARGIN_MS) {
    return accessToken;
  }
  if (!refreshToken) {
    throw new SpotifyConnectionError();
  }
  // The user can sign in again during the request. Do not replace those
  // tokens, which are newer.
  const unchanged = { _id: user._id, refreshToken };
  try {
    const tokens = await spotifyProvider.refresh(refreshToken);
    await UserModel.updateOne(unchanged, { $set: tokens });
    logger.info(`Refreshed token for ${user.username}`);
    return tokens.accessToken;
  } catch (e) {
    if (!(e instanceof InvalidGrantError)) {
      throw e;
    }
  }
  const { matchedCount } = await UserModel.updateOne(unchanged, {
    $set: {
      accessToken: null,
      refreshToken: null,
      expiresIn: 0,
      connectionLostAt: new Date(),
    },
  });
  if (matchedCount === 0) {
    return readAccessToken(userId);
  }
  logger.warn(`${user.username} must sign in to Spotify again`);
  // Tells the user.
  requestJob(CONNECTION_JOB);
  throw new SpotifyConnectionError();
}

const reading = new Map<string, Promise<string>>();

/** Returns a valid access token, and refreshes it first if needed. */
export function getAccessToken(userId: string) {
  // Spotify can replace the refresh token, so never use it twice at once.
  let token = reading.get(userId);
  if (!token) {
    token = readAccessToken(userId).finally(() => reading.delete(userId));
    reading.set(userId, token);
  }
  return token;
}

export interface SpotifyConnection {
  /** "expiring" from 14 days before the end. */
  state: "ok" | "expiring" | "lost";
  /** Unset for a short time after an update from an older version. */
  expiresAt?: Date;
  /**
   * The user signed in before the app stored the date, so the connection can
   * also end earlier than `expiresAt`.
   */
  latest: boolean;
  lostAt?: Date;
}

function addMonths(date: Date, months: number) {
  const result = new Date(date);
  result.setUTCMonth(result.getUTCMonth() + months);
  if (result.getUTCDate() !== date.getUTCDate()) {
    // For example 31 August: February has no such day, so take its last one.
    result.setUTCDate(0);
  }
  return result;
}

/** What `describeConnection` needs. */
export const CONNECTION_FIELDS = {
  refreshToken: 1,
  authorizedAt: 1,
  authorizedBefore: 1,
  connectionLostAt: 1,
} as const;

export function describeConnection(
  user: Pick<
    User,
    "refreshToken" | "authorizedAt" | "authorizedBefore" | "connectionLostAt"
  >,
  now = new Date(),
): SpotifyConnection {
  if (!user.refreshToken) {
    return { state: "lost", latest: false, lostAt: user.connectionLostAt };
  }
  const start = user.authorizedAt ?? user.authorizedBefore;
  const expiresAt = start && addMonths(start, CONNECTION_MONTHS);
  return {
    state:
      expiresAt && expiresAt.getTime() - now.getTime() <= WARNING_MS
        ? "expiring"
        : "ok",
    expiresAt,
    latest: !user.authorizedAt,
  };
}

export async function getConnection(userId: Types.ObjectId | string) {
  const user = await UserModel.findById(userId, CONNECTION_FIELDS).lean();
  return user ? describeConnection(user) : undefined;
}

export async function requireConnection(userId: Types.ObjectId) {
  if ((await getConnection(userId))?.state === "lost") {
    throw new SpotifyConnectionError();
  }
}
