import {
  AlbumModel,
  ArtistModel,
  InfosModel,
  TrackModel,
} from "../../database/Models";
import { PlayPlatform } from "../../database/schemas/info";
import { SpotifyImage } from "../../database/schemas/types";
import { User } from "../../database/schemas/user";
import {
  isUnknownName,
  UNKNOWN_ALBUM,
  UNKNOWN_ARTIST,
  UNKNOWN_SONG,
} from "../../spotify/unknownNames";
import { getWithDefault } from "../../tools/env";
import { findHomeCountry } from "../../tools/homeCountry";
import { DAY_MS, Zone } from "./time";

const HOUR_MS = 3_600_000;

/** One play with everything that the algorithms need. */
export interface Play {
  /** When the play ended, like `played_at`. */
  at: number;
  /** Listening time, or the length of the track if it is not known. */
  ms: number;
  exact: boolean;
  track: string;
  /** The same for all versions of a song, see songKey. */
  song: string;
  artist: string;
  album: string;
  /** Local day and hour. */
  day: number;
  hour: number;
  country?: string;
  shuffle?: boolean;
  platform?: PlayPlatform;
}

export interface TrackInfo {
  id: string;
  name: string;
  album: string;
}

export interface NamedInfo {
  id: string;
  name: string;
  images: SpotifyImage[];
}

export interface AlbumInfo extends NamedInfo {
  artist: string;
  releaseYear?: number;
  /** Only if the exact date is known. */
  releaseDay?: number;
}

export interface History {
  zone: Zone;
  /** All plays, oldest first. */
  plays: Play[];
  tracks: Map<string, TrackInfo>;
  albums: Map<string, AlbumInfo>;
  artists: Map<string, NamedInfo>;
  /** See findHomeCountry. */
  home?: string;
}

// Words that name another version of the same recording. Live versions,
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
  return `${artist}|${title || name.toLowerCase()}`;
}

function parseRelease(date: string | undefined, precision: string | undefined) {
  const releaseYear = Number(date?.slice(0, 4));
  // Spotify uses the year 0 for unknown dates.
  if (!date || !(releaseYear > 1900)) {
    return {};
  }
  const time = precision === "day" ? Date.parse(date) : NaN;
  return {
    releaseYear,
    releaseDay: Number.isNaN(time) ? undefined : time / DAY_MS,
  };
}

const BATCH = { batchSize: 20_000 };

async function readHistory(user: User): Promise<History> {
  const zone = new Zone(
    user.settings.timezone ?? getWithDefault("TIMEZONE", "Europe/Paris"),
  );
  const [infos, trackList, albumList, artistList] = await Promise.all([
    InfosModel.collection
      .find(
        { owner: user._id, blacklistedBy: { $exists: false } },
        {
          projection: {
            _id: 0,
            id: 1,
            songId: 1,
            albumId: 1,
            releaseId: 1,
            primaryArtistId: 1,
            durationMs: 1,
            msPlayed: 1,
            played_at: 1,
            country: 1,
            shuffle: 1,
            platform: 1,
          },
          ...BATCH,
        },
      )
      .toArray(),
    TrackModel.collection
      .find({}, { projection: { _id: 0, id: 1, name: 1, album: 1 }, ...BATCH })
      .toArray(),
    AlbumModel.collection
      .find(
        {},
        {
          projection: {
            _id: 0,
            id: 1,
            name: 1,
            images: 1,
            artists: 1,
            release_date: 1,
            release_date_precision: 1,
          },
          ...BATCH,
        },
      )
      .toArray(),
    ArtistModel.collection
      .find({}, { projection: { _id: 0, id: 1, name: 1, images: 1 }, ...BATCH })
      .toArray(),
  ]);

  const tracks = new Map<string, TrackInfo>(
    trackList.map(({ id, name, album }) => [
      id,
      { id, name: name || UNKNOWN_SONG, album },
    ]),
  );
  const albums = new Map<string, AlbumInfo>(
    albumList.map((album) => [
      album.id,
      {
        id: album.id,
        name: album.name || UNKNOWN_ALBUM,
        images: album.images ?? [],
        artist: album.artists?.[0],
        ...parseRelease(album.release_date, album.release_date_precision),
      },
    ]),
  );
  const artists = new Map<string, NamedInfo>(
    artistList.map(({ id, name, images }) => [
      id,
      { id, name: name || UNKNOWN_ARTIST, images: images ?? [] },
    ]),
  );

  const songs = new Map<string, string>();
  const plays: Play[] = [];
  for (const info of infos) {
    const id: string = info.songId ?? info.id;
    const track = tracks.get(id);
    if (!track || !artists.has(info.primaryArtistId)) {
      continue;
    }
    let song = songs.get(id);
    if (!song) {
      song = isUnknownName(track.name)
        ? track.id
        : songKey(track.name, info.primaryArtistId);
      songs.set(id, song);
    }
    const at = info.played_at.getTime();
    const local = zone.toLocal(at);
    const day = Math.floor(local / DAY_MS);
    plays.push({
      at,
      ms: info.msPlayed ?? info.durationMs,
      exact: info.msPlayed !== undefined,
      track: id,
      song,
      artist: info.primaryArtistId,
      album: info.releaseId ?? info.albumId,
      day,
      hour: Math.floor((local - day * DAY_MS) / HOUR_MS),
      country: info.country,
      shuffle: info.shuffle,
      platform: info.platform,
    });
  }
  plays.sort((a, b) => a.at - b.at);
  return { zone, plays, tracks, albums, artists, home: findHomeCountry(plays) };
}

const KEEP_MS = 60_000;
const loaded = new Map<string, Promise<History>>();

/**
 * Loads all plays of a user. The result stays in memory for a minute, because
 * people open several recaps in a row and each needs the plays before it.
 *
 * @param version changes when the plays or the settings changed
 */
export function loadHistory(user: User, version: string) {
  const key = `${user._id.toString()}:${version}`;
  let history = loaded.get(key);
  if (!history) {
    history = readHistory(user);
    loaded.set(key, history);
    history.catch(() => loaded.delete(key));
    setTimeout(() => loaded.delete(key), KEEP_MS).unref();
  }
  return history;
}
