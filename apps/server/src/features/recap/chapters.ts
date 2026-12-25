import { Play } from "./history";
import { rank, tally } from "./ranking";

export interface ChapterOptions {
  /** Days per step: chapters start at the borders of these steps. */
  stepDays: number;
  minSteps: number;
  minChapters: number;
  maxChapters: number;
}

const MAX_ARTISTS = 300;
// A chapter must explain this much more than one long chapter does. Without a
// price, more chapters are always better.
const CHAPTER_PRICE = 0.031;
const SMOOTHING = 5;

/** The unit vector of a step: which artists make it different from the rest. */
function stepVectors(plays: Play[], from: number, steps: number, days: number) {
  const top = rank(tally(plays, (play) => play.artist).values(), "number")
    .slice(0, MAX_ARTISTS)
    .map(({ key }) => key);
  const position = new Map(top.map((artist, index) => [artist, index]));
  const vectors = Array.from(
    { length: steps },
    () => new Float64Array(top.length),
  );
  for (const play of plays) {
    const index = position.get(play.artist);
    const vector = vectors[Math.floor((play.day - from) / days)];
    if (index !== undefined && vector) {
      vector[index]! += 1;
    }
  }
  // Artists who are always there say little about a chapter (TF-IDF).
  const present = top.map(
    (_, index) => vectors.filter((vector) => vector[index]! > 0).length,
  );
  for (const vector of vectors) {
    let length = 0;
    for (let i = 0; i < vector.length; i += 1) {
      vector[i] =
        Math.log1p(vector[i]!) * Math.log((1 + steps) / (1 + present[i]!));
      length += vector[i]! ** 2;
    }
    length = Math.sqrt(length);
    for (let i = 0; length > 0 && i < vector.length; i += 1) {
      vector[i]! /= length;
    }
  }
  return vectors;
}

/**
 * How similar the steps of each possible chapter are. For unit vectors, the
 * sum of the cosines to their mean is the length of their sum.
 */
function similarities(vectors: Float64Array[]) {
  return vectors.map((_, start) => {
    const sum = new Float64Array(vectors[start]!.length);
    return vectors.slice(start).map((vector) => {
      let length = 0;
      for (let i = 0; i < sum.length; i += 1) {
        sum[i]! += vector[i]!;
        length += sum[i]! ** 2;
      }
      return Math.sqrt(length);
    });
  });
}

/**
 * Splits a range into chapters in which the listening was alike. Returns the
 * first step of each chapter, or undefined if there are no clear chapters.
 */
export function findChapterStarts(
  vectors: Float64Array[],
  { minSteps, minChapters, maxChapters }: ChapterOptions,
) {
  const steps = vectors.length;
  if (steps < minSteps * minChapters) {
    return undefined;
  }
  const similarity = similarities(vectors);
  // best[k][end]: the best split of the first `end` steps into k chapters.
  let best = Array.from({ length: steps + 1 }, (_, end) =>
    end >= minSteps ? similarity[0]![end - 1]! : -Infinity,
  );
  const cuts: number[][] = [[]];
  let result: { score: number; chapters: number } | undefined;
  for (let chapters = 2; chapters <= maxChapters; chapters += 1) {
    const next = Array.from({ length: steps + 1 }, () => -Infinity);
    const cut = Array.from({ length: steps + 1 }, () => 0);
    for (let end = chapters * minSteps; end <= steps; end += 1) {
      for (let start = minSteps; start <= end - minSteps; start += 1) {
        const score = best[start]! + similarity[start]![end - start - 1]!;
        if (score > next[end]!) {
          next[end] = score;
          cut[end] = start;
        }
      }
    }
    best = next;
    cuts.push(cut);
    const score = best[steps]! - chapters * CHAPTER_PRICE * steps;
    if (
      chapters >= minChapters &&
      Number.isFinite(score) &&
      score > (result?.score ?? -Infinity)
    ) {
      result = { score, chapters };
    }
  }
  if (!result) {
    return undefined;
  }
  const starts: number[] = [];
  let end = steps;
  for (let chapter = result.chapters; chapter > 1; chapter -= 1) {
    end = cuts[chapter - 1]![end]!;
    starts.unshift(end);
  }
  return [0, ...starts];
}

/** What a chapter has more of than the rest of the period, best first. */
export function characteristic(
  chapter: Play[],
  plays: Play[],
  keyOf: (play: Play) => string,
) {
  const everywhere = tally(plays, keyOf);
  const share = chapter.length / plays.length;
  return [...tally(chapter, keyOf).values()]
    .map(({ key, plays: count }) => ({
      key,
      score:
        ((count + SMOOTHING) /
          (everywhere.get(key)!.plays * share + SMOOTHING)) *
        Math.log1p(count),
    }))
    .sort((a, b) => b.score - a.score || (a.key < b.key ? -1 : 1))
    .map(({ key }) => key);
}

export function findChapters(
  plays: Play[],
  range: { from: number; to: number },
  options: ChapterOptions,
) {
  // The last step takes the days that are too few for an own step.
  const steps = Math.max(
    1,
    Math.floor((range.to - range.from) / options.stepDays),
  );
  const starts = findChapterStarts(
    stepVectors(plays, range.from, steps, options.stepDays),
    options,
  );
  return starts?.map((start, index) => {
    const from = range.from + start * options.stepDays;
    const next = starts[index + 1];
    const to =
      next === undefined ? range.to : range.from + next * options.stepDays;
    return {
      from,
      to,
      plays: plays.filter((play) => play.day >= from && play.day < to),
    };
  });
}
