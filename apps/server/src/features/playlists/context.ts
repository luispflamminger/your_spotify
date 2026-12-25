import { Types } from "mongoose";

import {
  AlbumModel,
  ArtistGenresModel,
  ArtistModel,
  ArtistSimilarityModel,
  InfosModel,
  TrackModel,
  UserModel,
} from "../../database/Models";
import { StoredGenre } from "../../database/schemas/genres";
import { HAS_NAME } from "../../spotify/unknownNames";
import { getWithDefault } from "../../tools/env";
import { logger } from "../../tools/logger";
import { ancestorsOf } from "../genres/vocabulary";
import {
  getLikedTracks,
  getPlaylistsWithItems,
  PlaylistWithItems,
} from "../library";
import { songKey } from "../library/recordings";
import {
  addGenre,
  addScaled,
  emptyVector,
  GenreVector,
  normalise,
  UNKNOWN,
} from "./vectors";

export interface Song {
  id: string;
  /** Equal for the same song on another release. */
  key: string;
  name: string;
  durationMs: number;
  /** The primary artist is the first one. */
  artistIds: string[];
  albumId: string;
  /** Release year of the album. */
  year?: number;
  likedAt?: Date;
  plays: number;
  lastPlayedAt?: Date;
  /** Genres with their wider genres, length 1. `UNKNOWN` without a genre. */
  genres: GenreVector;
  /** Region of the primary artist, for example "nordic". */
  region?: string;
}

export interface Artist {
  id: string;
  name: string;
  genres: StoredGenre[];
  region?: string;
  /** See `Song.genres`. */
  vector: GenreVector;
  /** Similar artists and artists that the user plays together with it. */
  neighbours: Map<string, number>;
}

/** All plays, oldest first. Arrays of numbers, because there are many. */
export interface Plays {
  /** Milliseconds since 1970. */
  times: Float64Array;
  /** Index into `songIds`. */
  songs: Uint32Array;
  songIds: string[];
  /** Song IDs that are not the main one of their song, with that one. */
  mainIds: Map<string, string>;
}

/** Everything that playlists are made from. */
export interface MusicContext {
  userId: string;
  timezone: string;
  songs: Map<string, Song>;
  artists: Map<string, Artist>;
  plays: Plays;
  /** The user's playlists whose songs are known. */
  playlists: (PlaylistWithItems & {
    items: { id: string; addedAt?: Date }[];
  })[];
}

// A wider genre counts less: two trap songs have more in common than a trap
// and a boom bap song, but those are not strangers either.
const PARENT_FACTOR = 0.5;
const FEATURED_FACTOR = 0.4;
// Playing together is personal, so it counts as much as the open sources.
const TOGETHER_FACTOR = 1.5;

async function loadPlays(userId: string): Promise<Plays> {
  const rows = await InfosModel.aggregate<{
    _id: string;
    main: string | null;
    times: Date[];
  }>([
    {
      $match: {
        owner: new Types.ObjectId(userId),
        blacklistedBy: { $exists: false },
      },
    },
    // One document per song is much faster to read than one per play.
    {
      $group: {
        _id: "$id",
        main: { $max: "$songId" },
        times: { $push: "$played_at" },
      },
    },
  ]);
  const songIds = rows.map((row) => row._id);
  const plays = rows
    .flatMap((row, song) => row.times.map((time) => ({ time: +time, song })))
    .sort((a, b) => a.time - b.time);
  return {
    times: Float64Array.from(plays, (play) => play.time),
    songs: Uint32Array.from(plays, (play) => play.song),
    songIds,
    mainIds: new Map(
      rows.flatMap(({ _id, main }) => (main ? [[_id, main]] : [])),
    ),
  };
}

/** Rare genres say more about a song than those of half the library. */
function rarity(artists: { genres: StoredGenre[] }[]) {
  const counts = new Map<string, number>();
  for (const { genres } of artists) {
    const names = genres.flatMap(({ genre }) => [genre, ...ancestorsOf(genre)]);
    for (const name of new Set(names)) {
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
  }
  return (genre: string) =>
    Math.log(1 + artists.length / (1 + (counts.get(genre) ?? 0)));
}

export function genreVector(
  genres: Pick<StoredGenre, "genre" | "weight">[],
  weigh: (genre: string) => number,
): GenreVector {
  const vector = emptyVector();
  for (const { genre, weight } of genres) {
    let factor = 1;
    for (const name of [genre, ...ancestorsOf(genre)]) {
      addGenre(vector, name, weight * factor * weigh(name));
      factor *= PARENT_FACTOR;
    }
  }
  return normalise(vector);
}

async function loadArtists(ids: string[]) {
  const [names, genres, similarities] = await Promise.all([
    ArtistModel.find({ id: { $in: ids } }, { _id: 0, id: 1, name: 1 }).lean(),
    ArtistGenresModel.find(
      { artistId: { $in: ids } },
      { _id: 0, artistId: 1, genres: 1, region: 1 },
    ).lean(),
    ArtistSimilarityModel.find(
      { artistId: { $in: ids } },
      { _id: 0, artistId: 1, similar: 1, together: 1 },
    ).lean(),
  ]);
  const genresById = new Map(genres.map((g) => [g.artistId, g]));
  const similarById = new Map(similarities.map((s) => [s.artistId, s]));
  const weigh = rarity(genres);
  return new Map(
    names.map(({ id, name }): [string, Artist] => {
      const neighbours = new Map<string, number>();
      const { similar = [], together = [] } = similarById.get(id) ?? {};
      for (const { artistId, score } of similar) {
        neighbours.set(artistId, score);
      }
      for (const { artistId, score } of together) {
        const known = neighbours.get(artistId) ?? 0;
        const personal = Math.min(1, score * TOGETHER_FACTOR);
        neighbours.set(artistId, 1 - (1 - known) * (1 - personal));
      }
      const { genres: own = [], region } = genresById.get(id) ?? {};
      return [
        id,
        {
          id,
          name,
          genres: own,
          region,
          vector: genreVector(own, weigh),
          neighbours,
        },
      ];
    }),
  );
}

function songGenres(artistIds: string[], artists: Map<string, Artist>) {
  const vectors = artistIds.map((id) => artists.get(id)?.vector ?? UNKNOWN);
  // Most songs have one artist and can share its vector.
  if (vectors.slice(1).every((vector) => vector === UNKNOWN)) {
    return vectors[0] ?? UNKNOWN;
  }
  const sum = emptyVector();
  for (const [index, vector] of vectors.entries()) {
    addScaled(sum, vector, index === 0 ? 1 : FEATURED_FACTOR);
  }
  return normalise(sum);
}

const yearOf = (releaseDate: string | undefined) =>
  Number(releaseDate?.slice(0, 4)) || undefined;

async function loadContext(userId: string): Promise<MusicContext> {
  const [user, plays, liked, allPlaylists] = await Promise.all([
    UserModel.findById(userId, { "settings.timezone": 1 }).lean(),
    loadPlays(userId),
    getLikedTracks(userId),
    getPlaylistsWithItems(userId),
  ]);
  const playlists = allPlaylists.flatMap((playlist) =>
    playlist.items ? [{ ...playlist, items: playlist.items }] : [],
  );
  const songIds = [
    ...new Set([
      ...plays.songIds,
      ...liked.map((track) => track.id),
      ...playlists.flatMap((list) => list.items.map((item) => item.id)),
    ]),
  ];
  const tracks = await TrackModel.find(
    // A song without a name cannot be played any more.
    { id: { $in: songIds }, name: HAS_NAME },
    { _id: 0, id: 1, name: 1, duration_ms: 1, artists: 1, album: 1 },
  ).lean();
  const [albums, artists] = await Promise.all([
    AlbumModel.find(
      { id: { $in: [...new Set(tracks.map((track) => track.album))] } },
      { _id: 0, id: 1, release_date: 1 },
    ).lean(),
    loadArtists([...new Set(tracks.flatMap((track) => track.artists))]),
  ]);

  const yearByAlbum = new Map(
    albums.map((a) => [a.id, yearOf(a.release_date)]),
  );
  const likedAt = new Map(liked.map((track) => [track.id, track.addedAt]));
  // A liked song counts the plays of all releases, also of those that the user
  // did not like.
  const mainOf = (id: string) => plays.mainIds.get(id) ?? id;
  const count = new Map<string, { plays: number; last: number }>();
  for (const [index, song] of plays.songs.entries()) {
    const id = mainOf(plays.songIds[song]!);
    count.set(id, {
      plays: (count.get(id)?.plays ?? 0) + 1,
      last: plays.times[index]!,
    });
  }
  const songs = new Map(
    tracks.map((track): [string, Song] => {
      const played = count.get(mainOf(track.id));
      return [
        track.id,
        {
          id: track.id,
          key: songKey({
            id: track.id,
            name: track.name,
            artists: track.artists
              .slice(0, 1)
              .map((id) => ({ id, name: artists.get(id)?.name ?? "" })),
          }),
          name: track.name,
          durationMs: track.duration_ms,
          artistIds: track.artists,
          albumId: track.album,
          year: yearByAlbum.get(track.album),
          likedAt: likedAt.get(track.id),
          plays: played?.plays ?? 0,
          lastPlayedAt: played && new Date(played.last),
          genres: songGenres(track.artists, artists),
          region: artists.get(track.artists[0]!)?.region,
        },
      ];
    }),
  );
  return {
    userId,
    timezone: user?.settings.timezone ?? getWithDefault("TIMEZONE", "UTC"),
    songs,
    artists,
    plays,
    playlists,
  };
}

const FRESH_MS = 5 * 60 * 1000;
const KEPT_MS = 60 * 60 * 1000;

interface CachedContext {
  loadedAt: number;
  context: Promise<MusicContext>;
  refresh?: Promise<unknown>;
  forget: NodeJS.Timeout;
}

const cache = new Map<string, CachedContext>();

function store(userId: string, context: Promise<MusicContext>) {
  clearTimeout(cache.get(userId)?.forget);
  // It needs tens of megabytes, so keep it only while somebody uses it.
  const forget = setTimeout(() => cache.delete(userId), KEPT_MS);
  forget.unref();
  cache.set(userId, { loadedAt: Date.now(), context, forget });
}

/**
 * The user's music. Loading takes a second or two, so it is kept in memory.
 * An older copy is returned at once and replaced in the background, unless
 * `fresh` is set.
 */
export function getContext(
  userId: string,
  { fresh = false } = {},
): Promise<MusicContext> {
  const cached = cache.get(userId);
  if (!cached || fresh) {
    const context = loadContext(userId);
    store(userId, context);
    context.catch(() => cache.delete(userId));
    return context;
  }
  if (Date.now() - cached.loadedAt > FRESH_MS && !cached.refresh) {
    const context = loadContext(userId);
    cached.refresh = context
      .then(() => {
        // Meanwhile, a change can have made it outdated.
        if (cache.get(userId) === cached) {
          store(userId, context);
        }
      })
      .catch((e) => {
        cached.refresh = undefined;
        logger.error("Could not refresh the music context", e);
      });
  }
  return cached.context;
}

/** After a change that the next request must see. */
export function forgetAllContexts() {
  [...cache.keys()].forEach(forgetContext);
}

/** The same for one user. */
export function forgetContext(userId: string) {
  clearTimeout(cache.get(userId)?.forget);
  cache.delete(userId);
}
