import {
  ArtistGenre,
  getArtistGenres,
  getArtistPlays,
  GenreRange,
} from "./queries";
import { ancestorsOf, GENRE_FAMILIES, GenreFamily } from "./vocabulary";

export interface GenreNode {
  genre: string;
  label: string;
  family: GenreFamily;
  durationMs: number;
  plays: number;
  /** Number of artists. */
  artists: number;
  /** From -1 to 1. */
  x: number;
  y: number;
}

export interface GenreEdge {
  source: string;
  target: string;
  /** From 0 to 1, how much of the music of the two genres is the same. */
  weight: number;
}

export interface GenreMap {
  nodes: GenreNode[];
  edges: GenreEdge[];
}

const MAX_NODES = 90;
const EDGES_PER_NODE = 4;
const LAYOUT_STEPS = 300;
const PARENT_PULL = 0.35;

/**
 * The genres that the user listens to as a map: genres that share artists
 * are near each other. The same plays always give the same map.
 */
export async function getGenreMap(
  userId: string,
  range: GenreRange,
): Promise<GenreMap> {
  const plays = await getArtistPlays(userId, range);
  const genresByArtist = await getArtistGenres(plays.map((p) => p.artistId));
  const nodes = new Map<string, Omit<GenreNode, "x" | "y">>();
  const shared = new Map<string, number>();
  for (const { artistId, plays: count, durationMs } of plays) {
    const genres = genresByArtist.get(artistId) ?? [];
    for (const { genre, label, family, weight } of genres) {
      const node = nodes.get(genre) ?? {
        genre,
        label,
        family,
        durationMs: 0,
        plays: 0,
        artists: 0,
      };
      node.durationMs += durationMs * weight;
      node.plays += count * weight;
      node.artists += 1;
      nodes.set(genre, node);
    }
    addShared(shared, genres, durationMs);
  }

  const biggest = [...nodes.values()]
    .sort((a, b) => b.durationMs - a.durationMs || (a.genre < b.genre ? -1 : 1))
    .slice(0, MAX_NODES);
  const edges = strongestEdges(biggest, shared);
  const positions = layout(biggest, edges);
  return {
    nodes: biggest.map((node, index) => ({
      ...node,
      durationMs: Math.round(node.durationMs),
      plays: Math.round(node.plays),
      ...positions[index]!,
    })),
    edges,
  };
}

const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

function addShared(
  shared: Map<string, number>,
  genres: ArtistGenre[],
  durationMs: number,
) {
  for (const [index, a] of genres.entries()) {
    for (const b of genres.slice(index + 1)) {
      const key = pairKey(a.genre, b.genre);
      const amount = durationMs * Math.min(a.weight, b.weight);
      shared.set(key, (shared.get(key) ?? 0) + amount);
    }
  }
}

/** The few strongest edges of each node: all of them would be a hairball. */
function strongestEdges(
  nodes: Omit<GenreNode, "x" | "y">[],
  shared: Map<string, number>,
): GenreEdge[] {
  const duration = new Map(nodes.map((n) => [n.genre, n.durationMs]));
  const all = [...shared]
    .map(([key, amount]): GenreEdge => {
      const [source, target] = key.split("|") as [string, string];
      const smaller = Math.min(
        duration.get(source) ?? Infinity,
        duration.get(target) ?? Infinity,
      );
      return { source, target, weight: Math.min(1, amount / smaller) };
    })
    .filter((edge) => duration.has(edge.source) && duration.has(edge.target))
    .sort(
      (a, b) =>
        b.weight - a.weight ||
        pairKey(a.source, a.target).localeCompare(pairKey(b.source, b.target)),
    );
  const count = new Map<string, number>();
  return all
    .filter(({ source, target }) => {
      const [a, b] = [count.get(source) ?? 0, count.get(target) ?? 0];
      if (a >= EDGES_PER_NODE && b >= EDGES_PER_NODE) {
        return false;
      }
      count.set(source, a + 1);
      count.set(target, b + 1);
      return true;
    })
    .map((edge) => ({
      ...edge,
      weight: Math.round(edge.weight * 1000) / 1000,
    }));
}

/**
 * A small force layout: all nodes push each other away, edges pull. It
 * starts with each family in its own direction, so that Hip-Hop is always on
 * the same side of the map.
 */
function layout(
  nodes: Omit<GenreNode, "x" | "y">[],
  edges: GenreEdge[],
): { x: number; y: number }[] {
  if (nodes.length <= 1) {
    return nodes.map(() => ({ x: 0, y: 0 }));
  }
  const families = Object.keys(GENRE_FAMILIES);
  const maxDuration = nodes[0]!.durationMs || 1;
  const points = nodes.map((node, index) => {
    const angle =
      (2 * Math.PI * families.indexOf(node.family)) / families.length;
    // The golden angle spreads the nodes of a family without randomness.
    const spread = index * 2.399963;
    return {
      x: Math.cos(angle) + 0.25 * Math.cos(spread),
      y: Math.sin(angle) + 0.25 * Math.sin(spread),
      size: 0.35 + Math.sqrt(node.durationMs / maxDuration),
    };
  });
  const indexOf = new Map(nodes.map((node, index) => [node.genre, index]));
  const links = edges.map((edge) => ({
    a: indexOf.get(edge.source)!,
    b: indexOf.get(edge.target)!,
    pull: edge.weight,
  }));
  for (const [index, node] of nodes.entries()) {
    const parent = ancestorsOf(node.genre).find((name) => indexOf.has(name));
    if (parent) {
      links.push({ a: index, b: indexOf.get(parent)!, pull: PARENT_PULL });
    }
  }

  const ideal = 1.6 / Math.sqrt(nodes.length);
  for (let step = 0; step < LAYOUT_STEPS; step += 1) {
    const heat = 0.1 * (1 - step / LAYOUT_STEPS);
    const moves = points.map(() => ({ x: 0, y: 0 }));
    for (let i = 0; i < points.length; i += 1) {
      for (let j = i + 1; j < points.length; j += 1) {
        const dx = points[i]!.x - points[j]!.x;
        const dy = points[i]!.y - points[j]!.y;
        const distance = Math.max(0.01, Math.hypot(dx, dy));
        const room = ideal * (points[i]!.size + points[j]!.size);
        const force = (room * room) / distance / distance;
        moves[i]!.x += dx * force;
        moves[i]!.y += dy * force;
        moves[j]!.x -= dx * force;
        moves[j]!.y -= dy * force;
      }
    }
    for (const { a, b, pull } of links) {
      const dx = points[a]!.x - points[b]!.x;
      const dy = points[a]!.y - points[b]!.y;
      const force = (pull * Math.hypot(dx, dy)) / ideal;
      moves[a]!.x -= dx * force;
      moves[a]!.y -= dy * force;
      moves[b]!.x += dx * force;
      moves[b]!.y += dy * force;
    }
    for (const [index, point] of points.entries()) {
      // A weak pull to the centre keeps genres without edges on the map.
      const x = moves[index]!.x - point.x * 0.3;
      const y = moves[index]!.y - point.y * 0.3;
      const length = Math.max(0.01, Math.hypot(x, y));
      point.x += (x / length) * Math.min(length, heat);
      point.y += (y / length) * Math.min(length, heat);
    }
  }

  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const scale = (value: number, values: number[]) => {
    const min = Math.min(...values);
    const max = Math.max(...values);
    return (
      Math.round(((2 * (value - min)) / (max - min || 1) - 1) * 1000) / 1000
    );
  };
  return points.map(({ x, y }) => ({ x: scale(x, xs), y: scale(y, ys) }));
}
