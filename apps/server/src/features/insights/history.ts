import {
  AlbumModel,
  InfosModel,
  SkipModel,
  TrackModel,
} from "../../database/Models";
import { Album } from "../../database/schemas/album";
import { Infos } from "../../database/schemas/info";
import { Track } from "../../database/schemas/track";
import { User } from "../../database/schemas/user";
import { isUnknownName } from "../../spotify/unknownNames";
import { getWithDefault } from "../../tools/env";
import { tallyBy } from "./tally";
import { DAY_MS, MINUTE_MS, monthOf, Zone } from "./time";

/** All versions of a song that sound the same. */
export interface Song {
  /** Track ID of the version with the most plays. */
  id: string;
  /** The main artist. */
  artist: string;
  plays: number;
  /** Year of the oldest version, if the album is known. */
  releaseYear?: number;
  /** How often it was skipped in the first 30 seconds. */
  skips: number;
}

export interface Play {
  /** When the play ended, like `played_at`. */
  at: number;
  /** Listening time, or the length of the track if it is not known. */
  ms: number;
  exact: boolean;
  song: Song;
  artist: string;
  /** Local time: day since 1970, month since year 0, minute of the day. */
  day: number;
  month: number;
  minute: number;
  /**
   * The play was in the main country of the user, or its country is not
   * known. Only then does the time zone of the settings give the hour that
   * the user saw on the clock.
   */
  homeClock: boolean;
  country?: string;
  platform?: Infos["platform"];
  shuffle?: boolean;
  reasonStart?: string;
}

export interface History {
  /** Oldest first. Never empty. */
  plays: Play[];
  /** Also songs that were only skipped. */
  songs: Song[];
  zone: Zone;
  /** The local day now. */
  today: number;
  /**
   * The day when regular listening began. Many accounts have a few plays long
   * before that, and with them, the first weeks would not look like a start.
   */
  start: number;
}

export type StoredPlay = Pick<
  Infos,
  | "id"
  | "songId"
  | "primaryArtistId"
  | "durationMs"
  | "played_at"
  | "msPlayed"
  | "country"
  | "platform"
  | "shuffle"
  | "reasonStart"
>;

type StoredTrack = Pick<Track, "id" | "name" | "album"> & {
  artist: string | undefined;
};
type StoredAlbum = Pick<Album, "id" | "release_date">;

export interface StoredHistory {
  plays: StoredPlay[];
  /** One track ID per skip. */
  skips: string[];
  tracks: StoredTrack[];
  albums: StoredAlbum[];
}

// Words that name another edition of the same recording. Live versions,
// remixes and acoustic versions are different songs.
const EDITION =
  /remaster|re-?master|single version|album version|radio edit|explicit|clean|bonus track|deluxe|mono\b|stereo/i;
const FEATURING = /^(feat|ft|featuring|with)\b/i;

/** Joins the versions of a song on singles, albums and new editions. */
export function songKey(name: string, artist: string) {
  const title = name
    .replace(/\s*[([]([^)\]]*)[)\]]/g, (all, words: string) =>
      EDITION.test(words) || FEATURING.test(words.trim()) ? "" : all,
    )
    .replace(/\s+[-–]\s+([^-–]*)$/, (all, words: string) =>
      EDITION.test(words) ? "" : all,
    )
    .trim()
    .toLowerCase();
  return `${artist}\n${title || name.toLowerCase()}`;
}

function releaseYearOf(album: StoredAlbum) {
  const year = Number(album.release_date?.slice(0, 4));
  // Spotify uses the year 0 for unknown dates.
  return year > 1900 ? year : undefined;
}

const LONG_BREAK_DAYS = 90;
const FEW_PLAYS = 0.01;

/** The first day after the last long break that only a few plays precede. */
export function findStart(plays: Pick<Play, "day">[]) {
  let start = plays[0]!.day;
  for (let index = 1; index < plays.length * FEW_PLAYS; index += 1) {
    if (plays[index]!.day - plays[index - 1]!.day > LONG_BREAK_DAYS) {
      start = plays[index]!.day;
    }
  }
  return start;
}

/** Prepares the stored plays for the statistics. */
export function buildHistory(
  stored: StoredHistory,
  zone: Zone,
  now: number,
): History {
  const albumYears = new Map(
    stored.albums.map((album) => [album.id, releaseYearOf(album)]),
  );
  const tracks = new Map(stored.tracks.map((track) => [track.id, track]));
  const songsByKey = new Map<string, Song>();
  const songsByTrack = new Map<string, Song>();
  const playsPerTrack = new Map<string, number>();

  function songOf(trackId: string, artist: string | undefined) {
    const known = songsByTrack.get(trackId);
    if (known) {
      return known;
    }
    const track = tracks.get(trackId);
    const mainArtist = artist ?? track?.artist ?? "";
    const key =
      track && !isUnknownName(track.name)
        ? songKey(track.name, mainArtist)
        : trackId;
    const song = songsByKey.get(key) ?? {
      id: trackId,
      artist: mainArtist,
      plays: 0,
      skips: 0,
    };
    const year = track && albumYears.get(track.album);
    if (year && year < (song.releaseYear ?? Infinity)) {
      song.releaseYear = year;
    }
    songsByKey.set(key, song);
    songsByTrack.set(trackId, song);
    return song;
  }

  const [home] = tallyBy(stored.plays, (play) => play.country).ranked();
  const plays = stored.plays
    .map((play): Play => {
      const at = play.played_at.getTime();
      const local = zone.toLocal(at);
      const day = Math.floor(local / DAY_MS);
      const trackId = play.songId ?? play.id;
      const song = songOf(trackId, play.primaryArtistId);
      song.plays += 1;
      const trackPlays = (playsPerTrack.get(trackId) ?? 0) + 1;
      playsPerTrack.set(trackId, trackPlays);
      if (trackPlays > (playsPerTrack.get(song.id) ?? 0)) {
        song.id = trackId;
      }
      return {
        at,
        ms: play.msPlayed ?? play.durationMs,
        exact: play.msPlayed !== undefined,
        song,
        artist: play.primaryArtistId,
        day,
        month: monthOf(day),
        minute: Math.floor((local - day * DAY_MS) / MINUTE_MS),
        homeClock: play.country === undefined || play.country === home?.[0],
        country: play.country,
        platform: play.platform,
        shuffle: play.shuffle,
        reasonStart: play.reasonStart,
      };
    })
    .sort((a, b) => a.at - b.at);

  for (const trackId of stored.skips) {
    songOf(trackId, undefined).skips += 1;
  }

  return {
    plays,
    songs: [...songsByKey.values()],
    zone,
    today: Math.floor(zone.toLocal(now) / DAY_MS),
    start: findStart(plays),
  };
}

export const zoneOf = (user: User) =>
  new Zone(
    user.settings.timezone ?? getWithDefault("TIMEZONE", "Europe/Paris"),
  );

/** Skips that were a decision: the forward button in the first seconds. */
const SKIPPED = { reasonEnd: "fwdbtn" };

/** Reads all plays of the user. Takes about a second for 100,000 plays. */
export async function loadHistory(
  user: User,
  now = Date.now(),
): Promise<History | undefined> {
  // The driver is much faster than Mongoose for this many documents.
  const read = <T extends object>(
    model: { collection: typeof InfosModel.collection },
    filter: object,
    fields: (keyof T & string)[],
  ) =>
    model.collection
      .find(filter, {
        projection: {
          _id: 0,
          ...Object.fromEntries(fields.map((field) => [field, 1])),
        },
        batchSize: 20_000,
      })
      .toArray() as unknown as Promise<T[]>;

  const [plays, skips, tracks, albums] = await Promise.all([
    read<StoredPlay>(
      InfosModel,
      { owner: user._id, blacklistedBy: { $exists: false } },
      [
        "id",
        "songId",
        "primaryArtistId",
        "durationMs",
        "played_at",
        "msPlayed",
        "country",
        "platform",
        "shuffle",
        "reasonStart",
      ],
    ),
    read<{ id: string }>(SkipModel, { owner: user._id, ...SKIPPED }, ["id"]),
    read<Track>(TrackModel, {}, ["id", "name", "album", "artists"]),
    read<Album>(AlbumModel, { release_date: { $exists: true } }, [
      "id",
      "release_date",
    ]),
  ]);
  if (plays.length === 0) {
    return undefined;
  }
  return buildHistory(
    {
      plays,
      skips: skips.map((skip) => skip.id),
      tracks: tracks.map(({ artists, ...track }) => ({
        ...track,
        artist: artists?.[0],
      })),
      albums,
    },
    zoneOf(user),
    now,
  );
}
