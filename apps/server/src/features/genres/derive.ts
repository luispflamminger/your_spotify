import { ArtistGenres, StoredGenre } from "../../database/schemas/genres";
import {
  ancestorsOf,
  familyOf,
  globalGenre,
  localGenre,
  normaliseGenre,
} from "./vocabulary";

type Source = "musicbrainz" | "wikidata" | "deezer";

const MAX_GENRES = 8;
// Deezer has only about 20 wide genres.
const SOURCE_WEIGHT: Record<Source, number> = {
  musicbrainz: 1,
  wikidata: 0.6,
  deezer: 0.4,
};
// Tags with few votes are often jokes or mistakes when others have many.
const MIN_TAG_WEIGHT = 0.26;
// A wide genre says little when a narrower one inside it is known.
const WIDE_GENRE_FACTOR = 0.5;

export interface ArtistFacts {
  tags: ArtistGenres["tags"];
  country?: string;
  /** See `germanTitleShare`. */
  germanTitles: number;
  /** Number of known titles. */
  titles: number;
}

const GERMAN_COUNTRIES = ["DE", "AT", "CH"];
const GERMAN_TAGS = /^(german|deutsch|germany|deutschland|austrian)$/i;
const MIN_GERMAN_TITLES = 0.2;
const MIN_TITLES = 4;

/**
 * Country code whose scene the artist belongs to. The titles decide for
 * artists without a known country, which are mostly small German rappers.
 */
function sceneOf({ country, tags, germanTitles, titles }: ArtistFacts) {
  if (country) {
    return country;
  }
  const isGerman =
    tags.musicbrainz?.some((tag) => GERMAN_TAGS.test(tag.name)) ||
    (titles >= MIN_TITLES && germanTitles >= 2 * MIN_GERMAN_TITLES);
  return isGerman ? "DE" : undefined;
}

function localise(genre: string, facts: ArtistFacts, isChill: boolean) {
  const scene = sceneOf(facts);
  if (!scene) {
    return genre;
  }
  // Producers of lo-fi beats have no language.
  if (isChill && familyOf(genre) === "hip-hop") {
    return genre;
  }
  // Many German singers and bands have English lyrics, rappers do not.
  if (
    GERMAN_COUNTRIES.includes(scene) &&
    familyOf(genre) !== "hip-hop" &&
    facts.germanTitles < MIN_GERMAN_TITLES
  ) {
    return genre;
  }
  return localGenre(genre, scene);
}

/** Damps wide genres, keeps the strongest and makes the weights sum up to 1. */
export function finishGenres(genres: StoredGenre[]): StoredGenre[] {
  const wide = new Set(genres.flatMap((entry) => ancestorsOf(entry.genre)));
  const strongest = genres
    .map((entry) =>
      wide.has(entry.genre)
        ? { ...entry, weight: entry.weight * WIDE_GENRE_FACTOR }
        : entry,
    )
    .sort((a, b) => b.weight - a.weight || a.genre.localeCompare(b.genre))
    .slice(0, MAX_GENRES);
  const total = strongest.reduce((sum, entry) => sum + entry.weight, 0);
  return strongest.map((entry) => ({
    ...entry,
    weight: round(entry.weight / total),
    confidence: round(entry.confidence),
  }));
}

const round = (value: number) => Math.round(value * 1000) / 1000;

/** The genres that the sources give directly, in one vocabulary. */
export function directGenres(facts: ArtistFacts): StoredGenre[] {
  const found = new Map<string, { weight: number; source: Source }[]>();
  const names = Object.values(facts.tags)
    .flatMap((tags) => tags ?? [])
    .map((tag) => normaliseGenre(tag.name));
  const isChill = names.some((name) => name && familyOf(name) === "chill");

  for (const source of ["musicbrainz", "wikidata", "deezer"] as const) {
    const tags = facts.tags[source] ?? [];
    // A single vote is weak, also when no tag has more.
    const maxCount = Math.max(2, ...tags.map((tag) => tag.count));
    const weights = new Map<string, number>();
    for (const { name, count } of tags) {
      const genre = normaliseGenre(name);
      // Wikidata has no votes.
      const weight = source === "wikidata" ? 1 : count / maxCount;
      if (genre && weight >= MIN_TAG_WEIGHT) {
        const local = localise(genre, facts, isChill);
        weights.set(local, Math.max(weights.get(local) ?? 0, weight));
      }
    }
    for (const [genre, weight] of weights) {
      found.set(genre, [
        ...(found.get(genre) ?? []),
        { weight: weight * SOURCE_WEIGHT[source], source },
      ]);
    }
  }

  return finishGenres(
    [...found].map(([genre, evidence]) => ({
      genre,
      weight: evidence.reduce((sum, entry) => sum + entry.weight, 0),
      source: evidence.reduce((best, entry) =>
        entry.weight > best.weight ? entry : best,
      ).source,
      // Several sources that agree make a genre sure.
      confidence:
        1 -
        evidence.reduce((doubt, { weight }) => doubt * (1 - weight * 0.8), 1),
    })),
  );
}

export interface Neighbour {
  artistId: string;
  weight: number;
  source: "similar" | "listening";
}

const MAX_GUESS_CONFIDENCE = 0.55;
/** Sum of neighbour weights from which a guess has its full confidence. */
const ENOUGH_NEIGHBOURS = 2;
const MIN_NEIGHBOURS = 0.3;
const GUESSED_GENRES = 5;

/** Whether the sources say more than a wide genre such as "hip hop". */
export function isSpecific(genres: StoredGenre[]) {
  return genres.some(
    ({ genre, confidence }) =>
      ancestorsOf(genre).length > 0 && confidence >= 0.35,
  );
}

/**
 * Guesses the genres of an artist from its neighbours. What the sources say
 * directly stays: the guess only adds narrower genres of the same families.
 */
export function guessGenres(
  facts: ArtistFacts,
  direct: StoredGenre[],
  neighbours: Neighbour[],
  genresOf: (artistId: string) => StoredGenre[] | undefined,
): StoredGenre[] {
  const families = new Set(direct.map((entry) => familyOf(entry.genre)));
  const scene = sceneOf(facts);
  const isGerman = scene !== undefined && GERMAN_COUNTRIES.includes(scene);
  const weights = new Map<string, number>();
  let total = 0;
  let fromSimilar = 0;
  for (const { artistId, weight, source } of neighbours) {
    const genres = genresOf(artistId);
    if (!genres) {
      continue;
    }
    total += weight;
    fromSimilar += source === "similar" ? weight : 0;
    for (const entry of genres) {
      // An American rapper does not become a German one because the user
      // plays both.
      const genre =
        scene && !isGerman
          ? localGenre(globalGenre(entry.genre), scene)
          : localise(entry.genre, facts, false);
      if (families.size === 0 || families.has(familyOf(genre))) {
        weights.set(
          genre,
          (weights.get(genre) ?? 0) + weight * entry.weight * entry.confidence,
        );
      }
    }
  }
  const strongest = [...weights]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, GUESSED_GENRES);
  if (total < MIN_NEIGHBOURS || strongest.length === 0) {
    return direct;
  }

  const sum = strongest.reduce((acc, [, weight]) => acc + weight, 0);
  const confidence =
    MAX_GUESS_CONFIDENCE * Math.min(1, total / ENOUGH_NEIGHBOURS);
  const source = fromSimilar >= total / 2 ? "similar" : "listening";
  const merged = new Map(direct.map((entry) => [entry.genre, entry]));
  for (const [genre, weight] of strongest) {
    const known = merged.get(genre);
    const share = weight / sum;
    merged.set(
      genre,
      known
        ? { ...known, weight: known.weight + share }
        : {
            genre,
            weight: share,
            source,
            confidence: confidence * (0.5 + share / 2),
          },
    );
  }
  return finishGenres([...merged.values()]);
}
