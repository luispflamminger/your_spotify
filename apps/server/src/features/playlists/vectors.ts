import { allGenres } from "../genres/vocabulary";

/**
 * One number per genre of the vocabulary. Arrays are much faster than maps
 * here, and learning compares millions of vectors.
 */
export type GenreVector = Float32Array;

const indexOf = new Map(allGenres().map(({ name }, index) => [name, index]));
const names = [...indexOf.keys()];

export const emptyVector = (): GenreVector => new Float32Array(names.length);

/** All unknown music shares this vector. Do not change it. */
export const UNKNOWN = emptyVector();

export function addGenre(vector: GenreVector, genre: string, weight: number) {
  const index = indexOf.get(genre);
  if (index !== undefined) {
    vector[index]! += weight;
  }
}

export function addScaled(
  target: GenreVector,
  source: GenreVector,
  factor: number,
) {
  for (let i = 0; i < target.length; i += 1) {
    target[i]! += source[i]! * factor;
  }
}

export function dot(a: GenreVector, b: GenreVector) {
  let sum = 0;
  for (let i = 0; i < a.length; i += 1) {
    sum += a[i]! * b[i]!;
  }
  return sum;
}

/**
 * Like `dot`, for one vector and many others: a song has only a few of the
 * several hundred genres, so the rest is skipped.
 */
export function dotWith(a: GenreVector) {
  const used = [...a.keys()].filter((i) => a[i] !== 0);
  return (b: GenreVector) => {
    let sum = 0;
    for (const i of used) {
      sum += a[i]! * b[i]!;
    }
    return sum;
  };
}

/** Gives the vector the length 1. */
export function normalise(vector: GenreVector): GenreVector {
  const size = Math.sqrt(dot(vector, vector));
  return size < 1e-6 ? UNKNOWN : vector.map((value) => value / size);
}

/** Similarity from 0 (nothing in common) to 1 (same direction). */
export function cosine(a: GenreVector, b: GenreVector) {
  const size = Math.sqrt(dot(a, a) * dot(b, b));
  return size < 1e-6 ? 0 : dot(a, b) / size;
}

/** The genres with the biggest weights, without those that have none. */
export function strongestGenres(vector: GenreVector, limit: number) {
  return [...vector.entries()]
    .filter(([, weight]) => weight > 1e-6)
    .sort((a, b) => b[1] - a[1] || a[0] - b[0])
    .slice(0, limit)
    .map(([index]) => names[index]!);
}
