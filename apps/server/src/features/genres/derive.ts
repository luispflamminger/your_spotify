import { ArtistGenres, StoredGenre } from "../../database/schemas/genres";
import { countryOfTag, getScene } from "./scenes";
import {
  ancestorsOf,
  familyOf,
  globalGenre,
  localGenre,
  normaliseGenre,
} from "./vocabulary";

const SOURCES = ["musicbrainz", "wikidata", "deezer"] as const;
type Source = (typeof SOURCES)[number];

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
  /** Whether the artist has mostly English titles. */
  isEnglish: boolean;
}

/** The country whose scene the artist belongs to, from the sources. */
export function countryOf({
  country,
  tags,
}: Pick<ArtistFacts, "country" | "tags">) {
  if (country) {
    return country;
  }
  const votes = new Map<string, number>();
  for (const { name, count } of tags.musicbrainz ?? []) {
    const tagged = countryOfTag(name);
    if (tagged) {
      votes.set(tagged, (votes.get(tagged) ?? 0) + count);
    }
  }
  return [...votes].sort((a, b) => b[1] - a[1])[0]?.[0];
}

/**
 * Gives a genre the scene of the artist: "trap" from France is "french trap".
 * Singers and bands with English titles play for the whole world, wherever
 * they are from. Rappers use the language of their country also below English
 * titles.
 */
function localise(genre: string, facts: ArtistFacts) {
  return familyOf(genre) === "hip-hop" || !facts.isEnglish
    ? localGenre(genre, facts.country)
    : genre;
}

/** The genre of another artist as this one would make it. */
function adopt(genre: string, facts: ArtistFacts) {
  if (!facts.country) {
    return genre;
  }
  const other = globalGenre(genre);
  const own = localise(other?.genre ?? genre, facts);
  // An American rapper does not become a French one because the user plays
  // both. Inside one scene, the genre can be more exact than ours.
  return other?.region === getScene(facts.country)?.region &&
    own !== other?.genre
    ? genre
    : own;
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

const isLoFi = (genre: string) =>
  genre === "lo-fi" || ancestorsOf(genre).includes("lo-fi");

/**
 * The genres that the sources give directly, in one vocabulary. `country` in
 * `facts` is the scene of the artist, see `countryOf`.
 */
export function directGenres(facts: ArtistFacts): StoredGenre[] {
  const found = new Map<string, { weight: number; source: Source }[]>();
  const read = SOURCES.map((source) => {
    const tags = facts.tags[source] ?? [];
    // A single vote is weak, also when no tag has more.
    const maxCount = Math.max(2, ...tags.map((tag) => tag.count));
    return {
      source,
      tags: tags.flatMap(({ name, count }) => {
        const genre = normaliseGenre(name);
        // Wikidata has no votes.
        const weight = source === "wikidata" ? 1 : count / maxCount;
        return genre && weight >= MIN_TAG_WEIGHT
          ? [{ genre, weight, isCountry: countryOfTag(name) !== undefined }]
          : [];
      }),
    };
  });
  const all = read.flatMap(({ tags }) => tags);
  // "brazilian" is a genre of its own only when nothing else is known.
  const hasGenres = all.some((tag) => !tag.isCountry);
  // Producers of lo-fi beats have no language.
  const hasLoFi = all.some((tag) => isLoFi(tag.genre));

  for (const { source, tags } of read) {
    const weights = new Map<string, number>();
    for (const { genre, weight, isCountry } of tags) {
      if (isCountry && hasGenres) {
        continue;
      }
      const name =
        hasLoFi && familyOf(genre) === "hip-hop"
          ? genre
          : localise(genre, facts);
      weights.set(name, Math.max(weights.get(name) ?? 0, weight));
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
      const genre = adopt(entry.genre, facts);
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
