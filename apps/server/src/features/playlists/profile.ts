import { getGenre, normaliseGenre } from "../genres/vocabulary";
import { genreVector, MusicContext, Song } from "./context";
import {
  addScaled,
  cosine,
  dotWith,
  emptyVector,
  GenreVector,
  UNKNOWN,
} from "./vectors";

/** What one playlist is about, learned from its songs and its name. */
export interface PlaylistProfile {
  id: string;
  songs: Map<string, Song>;
  /** See `Song.key`. */
  keys: Set<string>;
  /** Number of songs per artist. Guests count, too. */
  artistCounts: Map<string, number>;
  albumCounts: Map<string, number>;
  /** Sum of the genre vectors of the songs. */
  genreSum: GenreVector;
  /** The different genre vectors and how many songs have them. */
  vectors: Map<GenreVector, number>;
  yearCounts: Map<number, number>;
  years: number;
  /** Number of songs per region, and of all songs with a known one. */
  regionCounts: Map<string, number>;
  withRegion: number;
  /** The genres that the name mentions, for example "boom bap". */
  nameGenres: GenreVector;
}

/** How well a song fits, as numbers that the model weighs. */
export const SIGNALS = [
  /** Songs of the same artists in the playlist. */
  "artist",
  /** Share of this artist's sorted songs that are in the playlist. */
  "artistHabit",
  /** Songs of the same album in the playlist. */
  "album",
  /** Similarity to the average genre of the playlist. */
  "genre",
  /** Similarity to the few songs with the nearest genres. */
  "genreNearest",
  /** The artist is similar to artists of the playlist. */
  "neighbours",
  /** Usual release years. */
  "era",
  /** Share of the playlist's songs that are from the same region. */
  "region",
  /** Genre in the name of the playlist. */
  "name",
  /** Big playlists get more songs. */
  "size",
] as const;
export type Signals = number[];

const NEAREST = 5;
const ERA_WIDTH = 3;
/** Neither for nor against: the logarithm of a half. */
const UNKNOWN_REGION = -0.7;

/**
 * Finds genres in a playlist name. The longest match wins, so that "boom bap"
 * and not "bap" is read, and each word counts once.
 */
export function genresInName(name: string) {
  const words = name
    .toLowerCase()
    .split(/[^\p{L}\p{N}&']+/u)
    .filter(Boolean);
  const genres: string[] = [];
  for (let start = 0; start < words.length; ) {
    let used = 1;
    for (let size = Math.min(4, words.length - start); size > 0; size -= 1) {
      const genre = normaliseGenre(words.slice(start, start + size).join(" "));
      if (genre && getGenre(genre)) {
        genres.push(genre);
        used = size;
        break;
      }
    }
    start += used;
  }
  return genres;
}

export function buildProfile(
  playlist: { id: string; name: string; items: { id: string }[] },
  songs: Map<string, Song>,
): PlaylistProfile {
  const members = playlist.items
    .map((item) => songs.get(item.id))
    .filter((song) => song !== undefined);
  const profile: PlaylistProfile = {
    id: playlist.id,
    songs: new Map(members.map((song) => [song.id, song])),
    keys: new Set(members.map((song) => song.key)),
    artistCounts: new Map(),
    albumCounts: new Map(),
    genreSum: emptyVector(),
    vectors: new Map(),
    yearCounts: new Map(),
    years: 0,
    regionCounts: new Map(),
    withRegion: 0,
    nameGenres: genreVector(
      genresInName(playlist.name).map((genre) => ({ genre, weight: 1 })),
      () => 1,
    ),
  };
  for (const song of profile.songs.values()) {
    count(profile, song, 1);
  }
  return profile;
}

function count(profile: PlaylistProfile, song: Song, by: 1 | -1) {
  const change = <K>(map: Map<K, number>, key: K) =>
    map.set(key, (map.get(key) ?? 0) + by);
  for (const artistId of song.artistIds) {
    change(profile.artistCounts, artistId);
  }
  change(profile.albumCounts, song.albumId);
  addScaled(profile.genreSum, song.genres, by);
  if (song.year) {
    change(profile.yearCounts, song.year);
    profile.years += by;
  }
  if (song.genres !== UNKNOWN) {
    change(profile.vectors, song.genres);
  }
  if (song.region) {
    change(profile.regionCounts, song.region);
    profile.withRegion += by;
  }
}

/** Runs `work` as if the song was not in the playlist, for honest tests. */
export function withoutSong<T>(
  profile: PlaylistProfile,
  song: Song,
  work: () => T,
): T {
  if (!profile.songs.has(song.id)) {
    return work();
  }
  profile.songs.delete(song.id);
  count(profile, song, -1);
  try {
    return work();
  } finally {
    count(profile, song, 1);
    profile.songs.set(song.id, song);
  }
}

/** Number of songs in all playlists per artist, without `song` itself. */
export function countSorted(profiles: PlaylistProfile[], song: Song) {
  const containing = profiles.filter((profile) =>
    profile.songs.has(song.id),
  ).length;
  return new Map(
    song.artistIds.map((id) => [
      id,
      profiles.reduce((sum, p) => sum + (p.artistCounts.get(id) ?? 0), 0) -
        containing,
    ]),
  );
}

/** Average similarity to the nearest songs of the playlist. */
function nearestGenres(profile: PlaylistProfile, song: Song) {
  const similarity = dotWith(song.genres);
  const similar = [...profile.vectors]
    .filter(([, number]) => number > 0)
    .map(([vector, number]) => ({ value: similarity(vector), number }))
    .sort((a, b) => b.value - a.value);
  let left = NEAREST;
  let sum = 0;
  for (const { value, number } of similar) {
    const used = Math.min(left, number);
    sum += value * used;
    left -= used;
    if (left === 0) {
      break;
    }
  }
  return sum / NEAREST;
}

/**
 * How usual the region of the song is in the playlist, as a logarithm: a
 * region that never occurs is a strong hint against it.
 */
function regionSignal(
  { regionCounts, withRegion }: PlaylistProfile,
  song: Song,
) {
  const same = song.region ? (regionCounts.get(song.region) ?? 0) : 0;
  return song.region ? Math.log((same + 1) / (withRegion + 2)) : UNKNOWN_REGION;
}

const averageOfBest = (values: number[], best: number) => {
  const top = values.sort((a, b) => b - a).slice(0, best);
  return top.length === 0 ? 0 : top.reduce((a, b) => a + b, 0) / top.length;
};

/**
 * Measures how well the song fits. `sortedSongs` is `countSorted` of
 * this song.
 */
export function measure(
  context: Pick<MusicContext, "artists">,
  profile: PlaylistProfile,
  song: Song,
  sortedSongs: Map<string, number>,
): Signals {
  const total = Math.max(1, profile.songs.size);
  let artist = 0;
  let habit = 0;
  let neighbours = 0;
  for (const [index, id] of song.artistIds.entries()) {
    const factor = index === 0 ? 1 : 0.4;
    const own = profile.artistCounts.get(id) ?? 0;
    artist = Math.max(artist, factor * Math.log1p(own));
    habit = Math.max(
      habit,
      // One song is no habit yet: +1 keeps the share low.
      (factor * own) / ((sortedSongs.get(id) ?? 0) + 1),
    );
    const near = context.artists.get(id)?.neighbours;
    if (near) {
      const scores = [...near]
        .filter(([other]) => (profile.artistCounts.get(other) ?? 0) > 0)
        .map(([, score]) => score);
      // Missing neighbours count as zero: one alone is a weak hint.
      while (scores.length < NEAREST) {
        scores.push(0);
      }
      neighbours = Math.max(
        neighbours,
        factor * averageOfBest(scores, NEAREST),
      );
    }
  }

  const known = song.genres !== UNKNOWN;
  let era = 0;
  if (song.year && profile.years > 0) {
    let density = 0;
    for (const [year, number] of profile.yearCounts) {
      const distance = (year - song.year) / ERA_WIDTH;
      density += number * Math.exp((-distance * distance) / 2);
    }
    era = density / profile.years;
  }
  return [
    artist,
    habit,
    Math.log1p(profile.albumCounts.get(song.albumId) ?? 0),
    known ? cosine(song.genres, profile.genreSum) : 0,
    known ? nearestGenres(profile, song) : 0,
    neighbours,
    era,
    regionSignal(profile, song),
    profile.nameGenres !== UNKNOWN && known
      ? cosine(song.genres, profile.nameGenres)
      : 0,
    Math.log(total) / 5,
  ];
}
