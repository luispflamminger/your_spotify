import { GENRE_LABELS, GENRE_TREE } from "./genreTree";
import { genreKey, getScene, splitSceneName } from "./scenes";

/**
 * The genre vocabulary: one spelling per genre, and how genres belong
 * together. MusicBrainz, Wikidata and Deezer each write genres in their own
 * way ("hip hop", "hip-hop", "Rap/Hip Hop"), and none of them has a complete
 * hierarchy.
 */

export const GENRE_FAMILIES = {
  "hip-hop": "Hip-Hop",
  pop: "Pop",
  rock: "Rock",
  electronic: "Electronic",
  "rnb-soul": "R&B & Soul",
  chill: "Lo-fi & Ambient",
  "jazz-blues": "Jazz & Blues",
  folk: "Folk & Country",
  metal: "Metal & Punk",
  latin: "Latin",
  reggae: "Reggae & Caribbean",
  world: "Around the World",
  classical: "Classical & Scores",
  spoken: "Children & Spoken Word",
} as const;

export type GenreFamily = keyof typeof GENRE_FAMILIES;

export interface GenreDefinition {
  name: string;
  /** The next wider genre. Undefined for the widest genres of a family. */
  parent?: string;
  family: GenreFamily;
}

/**
 * Rap is made in the language of the country, so each scene has its own
 * street rap, trap and so on. Sources rarely write "french trap", but they
 * give "trap" and the country.
 */
const RAP_STYLES: Record<string, string[]> = {
  "alternative rap": [
    "alternative hip hop",
    "underground hip hop",
    "conscious hip hop",
    "emo rap",
  ],
  "boom bap": ["boom bap", "old school hip hop", "jazz rap"],
  "street rap": ["gangsta rap", "hardcore hip hop"],
  trap: ["trap"],
  drill: ["drill"],
  "cloud rap": ["cloud rap", "plugg"],
  "pop rap": ["pop rap", "melodic rap"],
};
const RAP_SCENES = [
  "uk",
  "german",
  "french",
  "italian",
  "spanish",
  "latin",
  "brazilian",
  "polish",
  "russian",
  "balkan",
  "turkish",
  "arabic",
  "dutch",
  "nordic",
  "african",
  "korean",
  "japanese",
  "chinese",
  "indian",
];

const UPPER_CASE_WORDS = new Set(["uk", "edm", "idm", "ebm", "mpb"]);

const definitions = new Map<string, GenreDefinition>();
const nameByKey = new Map<string, string>();

function parseTree() {
  let family: GenreFamily | undefined;
  let branch: string[] = [];
  const aliases: [alias: string, name: string][] = [];
  for (const line of GENRE_TREE.split("\n")) {
    if (line.startsWith("#")) {
      family = line.slice(1) as GenreFamily;
      branch = [];
      continue;
    }
    if (!line || !family) {
      continue;
    }
    const depth = line.search(/\S/) / 2;
    const [name, others] = line.trim().split(" = ") as [string, string?];
    branch = [...branch.slice(0, depth), name];
    definitions.set(name, { name, parent: branch.at(-2), family });
    nameByKey.set(genreKey(name), name);
    for (const alias of others?.split(", ") ?? []) {
      aliases.push([genreKey(alias), name]);
    }
  }
  for (const [alias, name] of aliases) {
    // The first mention wins, and an alias never hides a genre.
    if (!nameByKey.has(alias)) {
      nameByKey.set(alias, name);
    }
  }
}
parseTree();

function addRapScenes() {
  for (const scene of RAP_SCENES) {
    const parent = nameByKey.get(`${scene} hip hop`)!;
    for (const [style, globals] of Object.entries(RAP_STYLES)) {
      const name = `${scene} ${style}`;
      if (!nameByKey.has(name)) {
        definitions.set(name, { name, parent, family: "hip-hop" });
        nameByKey.set(name, name);
      }
      for (const genre of globals) {
        const alias = genreKey(`${scene} ${genre}`);
        if (!nameByKey.has(alias)) {
          nameByKey.set(alias, nameByKey.get(name)!);
        }
      }
    }
  }
}
addRapScenes();

// MusicBrainz knows more than 2,000 genres and gets new ones. One that is
// not in the tree counts for the genre that its last words name: "dark
// cabaret pop" is pop. Longer endings come first.
const ENDINGS = [
  "drum and bass",
  "hip hop",
  "deep house",
  "boom bap",
  "house",
  "techno",
  "trance",
  "dubstep",
  "garage",
  "hardstyle",
  "hardcore",
  "drill",
  "trap",
  "phonk",
  "plugg",
  "rap",
  "metal",
  "punk",
  "soul",
  "funk",
  "disco",
  "jazz",
  "blues",
  "folk",
  "bluegrass",
  "country",
  "americana",
  "gospel",
  "worship",
  "reggae",
  "dancehall",
  "ska",
  "soca",
  "zouk",
  "r&b",
  "ambient",
  "synthwave",
  "vaporwave",
  "chant",
  "opera",
  "symphony",
  "concerto",
  "baroque",
  "classical",
  "cumbia",
  "salsa",
  "samba",
  "merengue",
  "bolero",
  "tango",
  "polka",
  "waltz",
  "indie",
  "rock",
  "pop",
  "comedy",
  "poetry",
];
// Other languages put the main word first: "cumbia villera", "samba de roda".
const BEGINNINGS = [
  "gamelan",
  "cumbia",
  "samba",
  "salsa",
  "merengue",
  "bolero",
  "tango",
  "funk",
  "forro",
  "sertanejo",
  "arrocha",
  "rumba",
  "corrido",
  "flamenco",
  "fado",
  "vals",
  "opera",
  "musique",
];
const BEGINNING_GENRES: Record<string, string> = {
  // Only Brazilian styles start with it: "funk carioca".
  funk: "brazilian funk",
  vals: "nueva canción",
  musique: "avant-garde classical",
};

/** Finds the genre for a tag of any source. Undefined if it is no genre. */
export function normaliseGenre(raw: string): string | undefined {
  const key = genreKey(raw);
  const exact =
    nameByKey.get(key) ??
    nameByKey.get(key.replace(/ (?:music|musik|musica|songs?|genre)$/, ""));
  if (exact) {
    return exact;
  }
  const ending = ENDINGS.find((word) => key.endsWith(` ${word}`));
  if (ending) {
    return nameByKey.get(ending);
  }
  const beginning = BEGINNINGS.find((word) => key.startsWith(`${word} `));
  return beginning && (BEGINNING_GENRES[beginning] ?? nameByKey.get(beginning));
}

export function getGenre(name: string) {
  return definitions.get(name);
}

export function familyOf(genre: string): GenreFamily {
  return definitions.get(genre)?.family ?? "world";
}

/** The wider genres, nearest first: "uk drill" gives "drill", "hip hop". */
export function ancestorsOf(genre: string) {
  const ancestors: string[] = [];
  let parent = definitions.get(genre)?.parent;
  while (parent) {
    ancestors.push(parent);
    parent = definitions.get(parent)?.parent;
  }
  return ancestors;
}

export function genreLabel(genre: string) {
  return (
    GENRE_LABELS[genre] ??
    genre
      .split(" ")
      .map((word) =>
        UPPER_CASE_WORDS.has(word)
          ? word.toUpperCase()
          : word.replace(/(^|[-&])\p{L}/gu, (start) => start.toUpperCase()),
      )
      .join(" ")
  );
}

export function allGenres() {
  return [...definitions.values()];
}

// The language matters most here. Jazz, house or folk from a country is not
// the same as "Japanese jazz", "French house" or "German folk".
const LOCALISED = new Set([
  "hip hop",
  ...Object.values(RAP_STYLES).flat(),
  "pop",
  "rock",
  "indie rock",
  "punk",
  "r&b",
  "contemporary r&b",
]);

// "german trap" is the trap of Germany: found from the names and the other
// spellings, so that each scene in the tree works without a table.
const localGenres = new Map<string, string>();
const globalByLocal = new Map<string, { region: string; genre: string }>();
for (const [key, local] of nameByKey) {
  const parts = splitSceneName(key);
  const genre = parts && nameByKey.get(parts.rest);
  if (genre && genre !== local && LOCALISED.has(genre)) {
    const id = `${parts.scene}|${genre}`;
    if (!localGenres.has(id)) {
      localGenres.set(id, local);
    }
    // The first entry is the most usual genre of the scene.
    if (!globalByLocal.has(local)) {
      globalByLocal.set(local, { region: parts.region, genre });
    }
  }
}

/**
 * Gives the genre of a country's scene: "trap" from France is "french trap".
 * Sources tag most rappers only as "hip hop", but the scene decides whether
 * two songs fit in one playlist.
 */
export function localGenre(genre: string, country: string | undefined) {
  const scene = getScene(country);
  for (const name of scene?.names ?? []) {
    const local = localGenres.get(`${name}|${genre}`);
    if (local) {
      return local;
    }
  }
  return genre;
}

/** The opposite of `localGenre`: "german trap" gives "trap" and the region. */
export function globalGenre(genre: string) {
  return globalByLocal.get(genre);
}
