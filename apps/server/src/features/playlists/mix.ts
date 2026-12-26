import { genreLabel } from "../genres/vocabulary";
import { MusicContext, Song } from "./context";
import { MixDefinition } from "./definitions";
import { playedNear, playlistsWith } from "./listening";
import { stableRandom } from "./random";
import { sharedGenre } from "./reasons";
import { addScaled, cosine, dot, emptyVector, normalise } from "./vectors";

export interface MixSong {
  id: string;
  reason: string;
  /** The user has not played or liked the song before. */
  isNew: boolean;
}

/** Two songs in a playlist of this length belong together. */
const SHORT_LIST = 200;

/** One seed: a song, or an artist with all songs. */
interface Seed {
  name: string;
  artistIds: string[];
  songs: Song[];
  genres: Song["genres"];
  year?: number;
}

type Part = "genre" | "artist" | "sessions" | "playlists" | "era";

interface Candidate {
  song: Song;
  score: number;
  /** The seed that fits best. */
  seed: Seed;
  parts: Record<Part, number>;
}

const WEIGHTS: Record<Part, number> = {
  genre: 0.42,
  artist: 0.24,
  sessions: 0.16,
  playlists: 0.12,
  era: 0.06,
};
const ERA_WIDTH = 8;
const DAY_MS = 24 * 60 * 60 * 1000;
/** From so many plays on, a song is an old friend. */
const WELL_KNOWN_PLAYS = 12;
/** How much another variation can change the order. */
const JITTER = 0.12;
/** Songs below this share of the best score do not belong into the mix. */
const MIN_RELATIVE_SCORE = 0.3;
const FORGOTTEN_AFTER_MS = 2 * 365 * DAY_MS;

function medianYear(songs: Song[]) {
  const years = songs.flatMap((song) => song.year ?? []).sort((a, b) => a - b);
  return years[Math.floor(years.length / 2)];
}

/** The artist whose songs a seed or a candidate counts for. */
const mainArtist = (song: Song) => song.artistIds[0]!;

export function resolveSeeds(
  context: MusicContext,
  seeds: MixDefinition["seeds"],
): Seed[] {
  return seeds.flatMap(({ type, id }): Seed[] => {
    if (type === "track") {
      const song = context.songs.get(id);
      return song
        ? [
            {
              name: song.name,
              artistIds: song.artistIds,
              songs: [song],
              genres: song.genres,
              year: song.year,
            },
          ]
        : [];
    }
    const artist = context.artists.get(id);
    if (!artist) {
      return [];
    }
    const songs = [...context.songs.values()].filter(
      (song) => mainArtist(song) === id,
    );
    return [
      {
        name: artist.name,
        artistIds: [id],
        songs,
        genres: artist.vector,
        year: medianYear(songs),
      },
    ];
  });
}

/**
 * One release per song. The one that the user liked or played most is the
 * one that the user knows.
 */
export function uniqueSongs(songs: Iterable<Song>) {
  const best = new Map<string, Song>();
  const value = (song: Song) => (song.likedAt ? 1000 : 0) + song.plays;
  for (const song of songs) {
    const previous = best.get(song.key);
    if (!previous || value(song) > value(previous)) {
      best.set(song.key, song);
    }
  }
  return [...best.values()];
}

/** How well the user knows the song, from 0 to 1. */
function familiarity(song: Song) {
  const plays = Math.log1p(song.plays) / Math.log1p(WELL_KNOWN_PLAYS);
  return Math.min(1, plays + (song.likedAt ? 0.4 : 0));
}

/** How strongly each seed pulls songs that were played or sorted with it. */
function relations(context: MusicContext, seed: Seed) {
  const ids = new Set(seed.songs.map((song) => song.id));
  const near = playedNear(context.plays, ids);
  const seedPlays = seed.songs.reduce((sum, song) => sum + song.plays, 0);
  const sessions = new Map(
    [...near].map(([id, score]) => [
      id,
      // Songs that are played all the time are near everything.
      score / Math.sqrt((context.songs.get(id)?.plays ?? 1) * (seedPlays + 5)),
    ]),
  );
  const lists = new Map<string, number>();
  for (const { items } of playlistsWith(context, ids)) {
    const seeds = items.filter((item) => ids.has(item.id)).length;
    // Being together in a short list means more.
    const weight = Math.min(1, seeds / 3 + 0.5) / Math.log2(8 + items.length);
    for (const { id } of items) {
      lists.set(id, (lists.get(id) ?? 0) + weight);
    }
  }
  return { sessions: scaleToOne(sessions), playlists: scaleToOne(lists) };
}

function scaleToOne(scores: Map<string, number>) {
  let max = 0;
  for (const score of scores.values()) {
    max = Math.max(max, score);
  }
  return max === 0
    ? scores
    : new Map([...scores].map(([id, score]) => [id, score / max]));
}

function artistScore(context: MusicContext, seed: Seed, song: Song) {
  let best = 0;
  for (const [index, id] of song.artistIds.entries()) {
    const factor = index === 0 ? 1 : 0.5;
    if (seed.artistIds.includes(id)) {
      return factor;
    }
    for (const seedArtist of seed.artistIds) {
      const score = context.artists.get(seedArtist)?.neighbours.get(id) ?? 0;
      best = Math.max(best, factor * score);
    }
  }
  return best;
}

export function scoreCandidates(
  context: MusicContext,
  seeds: Seed[],
  songs: Song[],
  definition: Pick<MixDefinition, "novelty" | "variation">,
): Candidate[] {
  const centre = emptyVector();
  for (const seed of seeds) {
    addScaled(centre, seed.genres, 1);
  }
  const direction = normalise(centre);
  const related = seeds.map((seed) => relations(context, seed));

  const candidates = songs.map((song): Candidate => {
    let best: Omit<Candidate, "score" | "song"> | undefined;
    let bestFit = -1;
    let sum = 0;
    for (const [index, seed] of seeds.entries()) {
      const { sessions, playlists } = related[index]!;
      const era =
        song.year && seed.year
          ? Math.exp(-(((song.year - seed.year) / ERA_WIDTH) ** 2) / 2)
          : 0.3;
      const parts = {
        genre: dot(song.genres, seed.genres),
        artist: artistScore(context, seed, song),
        sessions: sessions.get(song.id) ?? 0,
        playlists: playlists.get(song.id) ?? 0,
        era,
      };
      const fit = (Object.keys(WEIGHTS) as Part[]).reduce(
        (total, part) => total + WEIGHTS[part] * parts[part],
        0,
      );
      sum += fit;
      if (fit > bestFit) {
        bestFit = fit;
        best = { seed, parts };
      }
    }
    // Songs between all seeds are better than songs near only one.
    const fit =
      0.6 * bestFit +
      0.25 * (sum / seeds.length) +
      0.15 * WEIGHTS.genre * dot(song.genres, direction);
    const known = familiarity(song);
    const wish =
      definition.novelty * (1 - known) + (1 - definition.novelty) * known;
    const chance = stableRandom(`${definition.variation}:${song.id}`);
    return {
      song,
      ...best!,
      score: fit * (0.55 + 0.45 * wish) * (1 + JITTER * (chance - 0.5)),
    };
  });
  return candidates.sort(
    (a, b) => b.score - a.score || (a.song.id < b.song.id ? -1 : 1),
  );
}

/** Takes the best songs, but not too many of one artist. */
function select(
  candidates: Candidate[],
  start: Song[],
  { length, maxPerArtist }: Pick<MixDefinition, "length" | "maxPerArtist">,
) {
  const counts = new Map<string, number>();
  for (const song of start) {
    counts.set(mainArtist(song), (counts.get(mainArtist(song)) ?? 0) + 1);
  }
  const minScore = (candidates[0]?.score ?? 0) * MIN_RELATIVE_SCORE;
  const chosen: Candidate[] = [];
  for (const candidate of candidates) {
    if (chosen.length + start.length >= length || candidate.score < minScore) {
      break;
    }
    const artist = mainArtist(candidate.song);
    const count = counts.get(artist) ?? 0;
    if (count < maxPerArtist) {
      counts.set(artist, count + 1);
      chosen.push(candidate);
    }
  }
  return chosen;
}

/**
 * Puts songs with a similar style next to each other and never the same
 * artist twice in a row, if there are other artists left.
 */
export function orderSongs<T extends { song: Song }>(
  entries: T[],
  previous?: Song,
): T[] {
  const left = [...entries];
  const ordered: T[] = [];
  while (left.length > 0) {
    const last = ordered.at(-1)?.song ?? previous;
    const counts = new Map<string, number>();
    for (const { song } of left) {
      counts.set(mainArtist(song), (counts.get(mainArtist(song)) ?? 0) + 1);
    }
    let bestIndex = 0;
    let bestScore = -Infinity;
    for (const [index, { song }] of left.entries()) {
      const isSameArtist =
        last !== undefined &&
        (song.artistIds.includes(mainArtist(last)) ||
          last.artistIds.includes(mainArtist(song)));
      const score =
        // Artists with most songs left go first, or they end up together.
        (2 * counts.get(mainArtist(song))!) / left.length +
        (last ? cosine(last.genres, song.genres) : 0) -
        (isSameArtist ? 10 : 0) -
        // Good songs come early.
        index / (2 * entries.length);
      if (score > bestScore) {
        bestScore = score;
        bestIndex = index;
      }
    }
    ordered.push(...left.splice(bestIndex, 1));
  }
  return ordered;
}

const monthYear = new Intl.DateTimeFormat("en", {
  month: "long",
  year: "numeric",
});

/** The strongest reason why the song is in the mix. */
function explain(
  context: MusicContext,
  { song, seed, parts }: Candidate,
  now: number,
) {
  const { artist, sessions, playlists } = parts;
  const names = seed.artistIds.map((id) => context.artists.get(id)?.name);
  const artistName = names[0] ?? seed.name;
  const last = song.lastPlayedAt;
  const forgotten =
    last && song.plays >= 5 && now - last.getTime() > FORGOTTEN_AFTER_MS
      ? `, not heard since ${monthYear.format(last)}`
      : "";
  if (seed.artistIds.includes(mainArtist(song))) {
    return `Also by ${artistName}${forgotten}`;
  }
  if (song.artistIds.some((id) => seed.artistIds.includes(id))) {
    return `With ${artistName}${forgotten}`;
  }
  if (sessions >= 0.35) {
    return `You often play it with ${seed.name}${forgotten}`;
  }
  const ids = new Set(seed.songs.map((entry) => entry.id));
  const [list] =
    playlists > 0
      ? playlistsWith(context, ids)
          .filter((entry) => entry.items.some((item) => item.id === song.id))
          .sort((a, b) => a.items.length - b.items.length)
      : [];
  const nextTo = `Next to ${seed.name} in “${list?.name}”${forgotten}`;
  if (list && list.items.length <= SHORT_LIST) {
    return nextTo;
  }
  const genre = sharedGenre(song.genres, seed.genres);
  if (artist >= 0.35) {
    return `Similar to ${artistName}${genre ? ` (${genreLabel(genre)})` : ""}${forgotten}`;
  }
  if (list && playlists >= 0.5) {
    return nextTo;
  }
  return genre
    ? `${genreLabel(genre)}, like ${seed.name}${forgotten}`
    : `Goes with ${seed.name}${forgotten}`;
}

/**
 * Builds a mix from the user's music and from `discoveries`, songs that the
 * user does not know yet. The same input always gives the same mix.
 */
export function buildMix(
  context: MusicContext,
  definition: MixDefinition,
  {
    discoveries = [],
    isAllowed = () => true,
    now = Date.now(),
  }: {
    discoveries?: Song[];
    /** Other songs can still be seeds, but they are not in the mix. */
    isAllowed?: (song: Song) => boolean;
    now?: number;
  } = {},
): MixSong[] {
  const seeds = resolveSeeds(context, definition.seeds);
  if (seeds.length === 0) {
    return [];
  }
  const seedSongs = definition.seeds.flatMap(({ type, id }) =>
    type === "track" ? (context.songs.get(id) ?? []) : [],
  );
  const seedKeys = new Set(seedSongs.map((song) => song.key));
  const allowedSeeds = seedSongs.filter(isAllowed);
  const notAfter = now - definition.avoidDays * DAY_MS;
  const known = uniqueSongs([...context.songs.values()].filter(isAllowed));
  const knownKeys = new Set(known.map((song) => song.key));
  const songs = [
    ...known,
    ...discoveries.filter(
      (song) => !knownKeys.has(song.key) && isAllowed(song),
    ),
  ].filter(
    (song) =>
      !seedKeys.has(song.key) &&
      (definition.avoidDays === 0 ||
        !song.lastPlayedAt ||
        song.lastPlayedAt.getTime() < notAfter),
  );
  const chosen = select(
    scoreCandidates(context, seeds, songs, definition),
    allowedSeeds,
    definition,
  );
  const start = orderSongs(
    allowedSeeds.map((song) => ({ song, reason: "You chose this song" })),
  );
  const rest = orderSongs(chosen, start.at(-1)?.song).map((candidate) => ({
    song: candidate.song,
    reason: explain(context, candidate, now),
  }));
  return [...start, ...rest].map(({ song, reason }) => ({
    id: song.id,
    reason,
    isNew: song.plays === 0 && !song.likedAt && !context.songs.has(song.id),
  }));
}
