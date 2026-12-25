import { Types } from "mongoose";

import { InfosModel } from "../../database/Models";
import { getSongs, Song } from "./songs";

export interface PlayCount {
  plays: number;
  /** Listening time in milliseconds. */
  time: number;
  lastPlayedAt: Date;
}

/** Plays without a known listening time count as complete. */
export const LISTENING_TIME = {
  $sum: { $ifNull: ["$msPlayed", "$durationMs"] },
};

export interface PlayHistory {
  /** Plays per track ID. */
  plays: Map<string, PlayCount>;
  /** All tracks with a play. */
  tracks: Song[];
  /** Plays per song, over all of its releases: see `songKey`. */
  songs: Map<string, PlayCount>;
}

async function loadPlayHistory(userId: string): Promise<PlayHistory> {
  const rows = await InfosModel.aggregate<PlayCount & { _id: string }>([
    { $match: { owner: new Types.ObjectId(userId) } },
    {
      $group: {
        _id: "$id",
        plays: { $sum: 1 },
        time: LISTENING_TIME,
        lastPlayedAt: { $max: "$played_at" },
      },
    },
  ]);
  const plays = new Map(rows.map((row) => [row._id, row]));
  const tracks = await getSongs({ id: { $in: [...plays.keys()] } });
  const songs = new Map<string, PlayCount>();
  for (const { id, song } of tracks) {
    const track = plays.get(id)!;
    const other = songs.get(song);
    songs.set(song, {
      plays: track.plays + (other?.plays ?? 0),
      time: track.time + (other?.time ?? 0),
      lastPlayedAt:
        other && other.lastPlayedAt > track.lastPlayedAt
          ? other.lastPlayedAt
          : track.lastPlayedAt,
    });
  }
  return { plays, tracks, songs };
}

/** Names in the catalogue can change without a new play. */
const MAX_AGE_MS = 5 * 60 * 1000;

let cached:
  | { userId: string; playCount: number; history: Promise<PlayHistory> }
  | undefined;
let forgetTimer: NodeJS.Timeout | undefined;

/**
 * All plays of the user. Reading them takes most of the time of a library
 * page, and the user looks at several of these pages in a row, so the last
 * result is kept for some minutes, until there is a new play.
 */
export async function getPlayHistory(userId: string) {
  const playCount = await InfosModel.estimatedDocumentCount();
  if (cached?.userId === userId && cached.playCount === playCount) {
    return cached.history;
  }
  const history = loadPlayHistory(userId);
  const entry = { userId, playCount, history };
  const forget = () => {
    if (cached === entry) {
      cached = undefined;
    }
  };
  cached = entry;
  history.catch(forget);
  clearTimeout(forgetTimer);
  forgetTimer = setTimeout(forget, MAX_AGE_MS).unref();
  return history;
}
