import { expect, test } from "vitest";

import { countryOf, directGenres } from "./derive";
import { hasEnglishTitles } from "./matching";
import { MUSICBRAINZ_GENRES } from "./musicBrainzGenres.fixture";
import {
  allGenres,
  ancestorsOf,
  familyOf,
  globalGenre,
  localGenre,
  normaliseGenre,
} from "./vocabulary";

// Tables inside the tests and not "test.each": the setup empties a database
// before each test.

test("each genre is known under its own name and has a known parent", () => {
  const names = new Set(allGenres().map((genre) => genre.name));
  for (const { name, parent } of allGenres()) {
    expect(normaliseGenre(name)).toBe(name);
    expect(parent === undefined || names.has(parent)).toBe(true);
  }
});

test("every genre name of MusicBrainz has a place", () => {
  const lost = MUSICBRAINZ_GENRES.filter((name) => !normaliseGenre(name));
  expect(lost).toEqual([]);
});

test("reads the spellings of all sources", () => {
  const spellings = [
    ["Hip-Hop", "hip hop"],
    ["Rap/Hip Hop", "hip hop"],
    ["Straßenrap", "german street rap"],
    ["German hip-hop", "deutschrap"],
    ["R&B", "r&b"],
    ["drum 'n' bass", "drum and bass"],
    ["obscure cabaret pop", "pop"],
    // Also a name for Bulgarian chalga, but most taggers mean this.
    ["pop folk", "indie folk"],
    ["seen live", undefined],
  ] as const;
  for (const [tag, genre] of spellings) {
    expect(normaliseGenre(tag), tag).toBe(genre);
  }
});

test("puts genres of all kinds of music into the right family", () => {
  const families = [
    ["bakersfield sound", "folk"],
    ["Contemporary Country", "folk"],
    ["korean ballad", "pop"],
    ["Mandopop", "pop"],
    ["string quartet", "classical"],
    ["gregorian chant", "classical"],
    ["hard bop", "jazz-blues"],
    ["Carnatic", "world"],
    ["amapiano", "electronic"],
    ["highlife", "world"],
    ["dabke", "world"],
    ["türk halk müziği", "world"],
    ["forró", "latin"],
    ["funk carioca", "latin"],
    ["praise & worship", "pop"],
    ["technical death metal", "metal"],
    ["nursery rhymes", "spoken"],
    ["film score", "classical"],
    // Not in the tree: new genres count for their last or first word.
    ["cumbia futurista", "latin"],
    ["lunar bluegrass", "folk"],
  ] as const;
  for (const [tag, family] of families) {
    expect(familyOf(normaliseGenre(tag)!), tag).toBe(family);
  }
});

// Playlists store these names: they must stay, also after a rollback.
test("keeps the names that are stored in playlists", () => {
  for (const name of [
    "deutschrap",
    "german street rap",
    "german indie rock",
    "phonk",
    "latin",
    "world",
    "oriental",
    "asian",
    "folk",
    "j-pop",
  ]) {
    expect(normaliseGenre(name)).toBe(name);
  }
});

test("each scene of rap has its own styles", () => {
  expect(ancestorsOf("german trap")).toEqual(["deutschrap", "hip hop"]);
  expect(ancestorsOf("french drill")).toEqual(["french hip hop", "hip hop"]);
  expect(globalGenre("french drill")).toEqual({
    region: "french",
    genre: "drill",
  });
  // A country without an own scene uses that of its region.
  expect(localGenre("gangsta rap", "BE")).toBe("french street rap");
  expect(localGenre("gangsta rap", "AT")).toBe("german street rap");
  expect(localGenre("gangsta rap", undefined)).toBe("gangsta rap");
});

const tagged = (...names: string[]) => ({
  musicbrainz: names.map((name) => ({ name, count: 4 })),
});
const namesOf = (genres: { genre: string }[]) =>
  genres.map((entry) => entry.genre).sort();

test("puts a rapper into the scene of the country", () => {
  const scenes = [
    ["DE", ["deutschrap", "german trap"]],
    ["AT", ["deutschrap", "german trap"]],
    ["FR", ["french hip hop", "french trap"]],
    ["BE", ["french hip hop", "french trap"]],
    ["MX", ["latin hip hop", "latin trap"]],
    ["NG", ["african hip hop", "african trap"]],
    ["KR", ["korean hip hop", "korean trap"]],
    ["TR", ["turkish hip hop", "turkish trap"]],
    ["US", ["hip hop", "trap"]],
    // A country without an own scene in the tree.
    ["MN", ["hip hop", "trap"]],
  ] as const;
  const tags = tagged("hip hop", "trap");
  tags.musicbrainz.push({ name: "typo", count: 1 });
  for (const [country, genres] of scenes) {
    // Rappers use the language of their country also below English titles.
    for (const isEnglish of [true, false]) {
      const found = directGenres({ tags, country, isEnglish });
      expect(namesOf(found), country).toEqual(genres);
      expect(found.reduce((sum, { weight }) => sum + weight, 0)).toBeCloseTo(1);
    }
  }
});

test("knows the pop of a country, unless it is in English", () => {
  const scenes = [
    ["DE", "german pop"],
    ["FR", "french pop"],
    ["SE", "nordic pop"],
    ["KR", "k-pop"],
    ["IN", "indian pop"],
  ] as const;
  for (const [country, genre] of scenes) {
    const facts = { tags: tagged("pop"), country };
    expect(namesOf(directGenres({ ...facts, isEnglish: false }))).toEqual([
      genre,
    ]);
    expect(namesOf(directGenres({ ...facts, isEnglish: true }))).toEqual([
      "pop",
    ]);
  }
});

test("reads the scene from a tag when the country is not known", () => {
  expect(countryOf({ tags: tagged("pop", "Korean") })).toBe("KR");
  expect(countryOf({ tags: tagged("South Korea") })).toBe("KR");
  expect(countryOf({ tags: tagged("korean"), country: "US" })).toBe("US");
  expect(countryOf({ tags: tagged("pop") })).toBeUndefined();
});

test("a nationality is a genre only when nothing else is known", () => {
  const find = (...names: string[]) =>
    namesOf(
      directGenres({ tags: tagged(...names), country: "BR", isEnglish: false }),
    );
  expect(find("brazilian", "sertanejo")).toEqual(["sertanejo"]);
  expect(find("brazilian")).toEqual(["brazilian"]);
});

test("does not call lo-fi beats rap of the country", () => {
  for (const country of ["DE", "FR", "JP"]) {
    const genres = directGenres({
      tags: tagged("lo-fi hip hop", "hip hop"),
      country,
      isEnglish: false,
    });
    expect(namesOf(genres)).toEqual(["hip hop", "lo-fi hip hop"]);
  }
});

test("tells from titles whether an artist sings in English", () => {
  const artists = [
    [["The Way You Are", "Without My Heart", "Never Again", "Orbit"], true],
    [["Ohne dich", "Nur wir", "Never Again", "Orbit"], false],
    [["La vie en rose", "Je t'aime", "Paris", "Demain"], false],
    // Too few to say anything.
    [["And Then"], false],
  ] as const;
  for (const [titles, result] of artists) {
    expect(hasEnglishTitles([...titles]), titles[0]).toBe(result);
  }
});
