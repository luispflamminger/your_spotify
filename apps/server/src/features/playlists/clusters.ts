import { ancestorsOf, genreLabel, getGenre } from "../genres/vocabulary";
import { MusicContext, Song } from "./context";
import { MAX_RULE_GENRES } from "./definitions";

export interface GenreCluster {
  /** For example "Dream Pop & Bedroom Pop". */
  name: string;
  /** Most frequent first, as many as a rule can have. */
  genres: string[];
  songs: Song[];
}

interface Group {
  /** Genre to weight of its songs. */
  genres: Map<string, number>;
  songs: Song[];
}

const NAMED_GENRES = 2;
/** A second genre is in the name when it is this frequent. */
const MIN_NAME_SHARE = 0.25;

/** The genre that says most about the song: narrow, but not a rare guess. */
function mainGenre(context: Pick<MusicContext, "artists">, song: Song) {
  let best: string | undefined;
  let bestScore = 0;
  const genres = context.artists.get(song.artistIds[0]!)?.genres ?? [];
  for (const { genre, weight, confidence } of genres) {
    const depth = ancestorsOf(genre).length;
    const score = weight * (1 + 0.25 * depth) * (0.5 + confidence / 2);
    if (score > bestScore) {
      best = genre;
      bestScore = score;
    }
  }
  return best;
}

const sum = (values: Iterable<number>) =>
  [...values].reduce((total, value) => total + value, 0);

/** How much two groups belong together, from their place in the hierarchy. */
function kinship(a: Group, b: Group) {
  let score = 0;
  for (const [genreA, weightA] of a.genres) {
    const lineA = [genreA, ...ancestorsOf(genreA)];
    for (const [genreB, weightB] of b.genres) {
      const lineB = [genreB, ...ancestorsOf(genreB)];
      const common = lineA.find((genre) => lineB.includes(genre));
      let close = 0;
      if (common) {
        // Steps in the hierarchy between the two genres.
        const steps = lineA.indexOf(common) + lineB.indexOf(common);
        close = 1 / (1 + steps);
      } else if (getGenre(genreA)?.family === getGenre(genreB)?.family) {
        close = 0.15;
      }
      score += close * weightA * weightB;
    }
  }
  return score / (sum(a.genres.values()) * sum(b.genres.values()));
}

function nameOf(genres: [string, number][]) {
  const total = sum(genres.map(([, weight]) => weight));
  return genres
    .slice(0, NAMED_GENRES)
    .filter(([, weight], i) => i === 0 || weight / total >= MIN_NAME_SHARE)
    .map(([genre]) => genreLabel(genre))
    .join(" & ");
}

/**
 * Groups songs by genre: starts with one group per genre, then joins the
 * smallest group with its nearest relative until all are big enough. Groups
 * without a relative stay out.
 */
export function clusterByGenre(
  context: Pick<MusicContext, "artists">,
  songs: Song[],
  { minSongs, maxClusters }: { minSongs: number; maxClusters: number },
): GenreCluster[] {
  const byGenre = new Map<string, Song[]>();
  for (const song of songs) {
    const genre = mainGenre(context, song);
    if (genre) {
      byGenre.set(genre, [...(byGenre.get(genre) ?? []), song]);
    }
  }
  let groups: Group[] = [...byGenre]
    .sort((a, b) => (a[0] < b[0] ? -1 : 1))
    .map(([genre, own]) => ({
      genres: new Map([[genre, own.length]]),
      songs: own,
    }));

  const done: Group[] = [];
  while (groups.length > 0) {
    groups.sort((a, b) => a.songs.length - b.songs.length);
    const smallest = groups[0]!;
    if (
      smallest.songs.length >= minSongs &&
      groups.length + done.length <= maxClusters
    ) {
      break;
    }
    groups = groups.slice(1);
    let nearest: Group | undefined;
    let nearestScore = 0;
    for (const group of groups) {
      const score = kinship(smallest, group);
      if (score > nearestScore) {
        nearest = group;
        nearestScore = score;
      }
    }
    if (nearest) {
      for (const [genre, weight] of smallest.genres) {
        nearest.genres.set(genre, (nearest.genres.get(genre) ?? 0) + weight);
      }
      nearest.songs.push(...smallest.songs);
    } else if (smallest.songs.length >= minSongs) {
      done.push(smallest);
    }
  }

  return [...done, ...groups]
    .sort((a, b) => b.songs.length - a.songs.length)
    .map(({ genres, songs: own }) => {
      const sorted = [...genres].sort(
        (a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1),
      );
      return {
        name: nameOf(sorted),
        genres: sorted.slice(0, MAX_RULE_GENRES).map(([genre]) => genre),
        songs: own,
      };
    });
}
