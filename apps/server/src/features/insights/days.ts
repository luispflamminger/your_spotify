import { PipelineStage } from "mongoose";

import { InfosModel } from "../../database/Models";
import { ItemType } from "../../database/queries/stats";
import { Infos } from "../../database/schemas/info";
import { User } from "../../database/schemas/user";
import { Entities, getEntities } from "./entities";
import { zoneOf } from "./history";
import { DAY_MS, dayKey, dayOf, MINUTE_MS, parseDayKey } from "./time";

export interface DayPlays extends Entities {
  date: string;
  ms: number;
  /** Oldest first. `minute` is the local minute of the day. */
  plays: { songId: string; minute: number; ms: number }[];
}

type StoredPlay = Pick<
  Infos,
  "id" | "songId" | "played_at" | "durationMs" | "msPlayed"
>;

const msOf = (play: StoredPlay) => play.msPlayed ?? play.durationMs;

function playsBetween(user: User, start: number, end: number) {
  return {
    owner: user._id,
    blacklistedBy: { $exists: false },
    played_at: { $gte: new Date(start), $lt: new Date(end) },
  };
}

/** Everything that was played on a local day. */
export async function getDay(user: User, date: string): Promise<DayPlays> {
  const zone = zoneOf(user);
  const day = parseDayKey(date);
  const plays = await InfosModel.find(
    playsBetween(user, zone.startOfDay(day), zone.startOfDay(day + 1)),
    { _id: 0, id: 1, songId: 1, played_at: 1, durationMs: 1, msPlayed: 1 },
  )
    .sort({ played_at: 1 })
    .lean<StoredPlay[]>();
  return {
    date,
    ms: plays.reduce((sum, play) => sum + msOf(play), 0),
    plays: plays.map((play) => ({
      songId: play.songId ?? play.id,
      ms: msOf(play),
      minute: Math.floor(
        (zone.toLocal(play.played_at.getTime()) - day * DAY_MS) / MINUTE_MS,
      ),
    })),
    ...(await getEntities({
      songIds: plays.map((play) => play.songId ?? play.id),
    })),
  };
}

export interface OnThisDay extends Entities {
  /** Former years with plays on this date, newest first. */
  years: {
    year: number;
    date: string;
    plays: number;
    ms: number;
    /** Most played first, at most four. */
    songs: { songId: string; plays: number }[];
  }[];
}

const SONGS_PER_YEAR = 4;

/** What was played on this date in former years. */
export async function getOnThisDay(
  user: User,
  date?: string,
): Promise<OnThisDay> {
  const zone = zoneOf(user);
  const today = date ?? dayKey(Math.floor(zone.toLocal(Date.now()) / DAY_MS));
  const [year, month, dayOfMonth] = today.split("-").map(Number) as [
    number,
    number,
    number,
  ];
  const first = await InfosModel.findOne(
    { owner: user._id },
    { played_at: 1, _id: 0 },
  )
    .sort({ played_at: 1 })
    .lean();
  const firstYear = first?.played_at.getUTCFullYear() ?? year;
  const days = Array.from(
    { length: Math.max(0, year - firstYear) },
    (_, index) => dayOf(year - 1 - index, month, dayOfMonth),
    // On 29 February, the other years would give 1 March.
  ).filter((day) => dayKey(day).slice(5) === today.slice(5));
  const years = await Promise.all(
    days.map(async (day) => {
      const plays = await InfosModel.aggregate<{
        _id: string;
        plays: number;
        ms: number;
      }>([
        {
          $match: playsBetween(
            user,
            zone.startOfDay(day),
            zone.startOfDay(day + 1),
          ),
        },
        {
          $group: {
            _id: ItemType.track.key,
            plays: { $sum: 1 },
            ms: { $sum: { $ifNull: ["$msPlayed", "$durationMs"] } },
          },
        },
        { $sort: { plays: -1, ms: -1, _id: 1 } },
      ] satisfies PipelineStage[]);
      return {
        year: Number(dayKey(day).slice(0, 4)),
        date: dayKey(day),
        plays: plays.reduce((sum, song) => sum + song.plays, 0),
        ms: plays.reduce((sum, song) => sum + song.ms, 0),
        songs: plays
          .slice(0, SONGS_PER_YEAR)
          .map((song) => ({ songId: song._id, plays: song.plays })),
      };
    }),
  );
  const withPlays = years.filter(({ plays }) => plays > 0);
  return {
    years: withPlays,
    ...(await getEntities({
      songIds: withPlays.flatMap(({ songs }) => songs.map((s) => s.songId)),
    })),
  };
}
