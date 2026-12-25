import { Types } from "mongoose";
import { beforeEach, expect, test, vi } from "vitest";

import { createTestUser } from "../../../test/helpers";
import {
  ArtistGenresModel,
  ArtistModel,
  ArtistSimilarityModel,
  InfosModel,
  TrackModel,
} from "../../database/Models";
import { directGenres } from "./derive";
import { checkArtists, getArtistsToCheck, Sources } from "./enrichment";
import {
  getArtistGenres,
  getGenreMap,
  getGenreProfile,
  getSimilarArtists,
} from "./index";
import { updateGenres } from "./update";
import { allGenres, ancestorsOf, normaliseGenre } from "./vocabulary";

const ALWAYS = { start: new Date(0), end: new Date("2100-01-01") };

let api: Sources;

beforeEach(() => {
  api = {
    getDeezerAlbumGenres: vi.fn(async () => []),
    getDeezerRelatedArtists: vi.fn(async () => []),
    searchDeezerTracks: vi.fn(async () => []),
    getListenBrainzArtists: vi.fn(async () => []),
    getListenBrainzSimilarArtists: vi.fn(async () => []),
    getMusicBrainzArtistsByUrl: vi.fn(async () => new Map()),
    searchMusicBrainzRecordings: vi.fn(async () => []),
    getWikidataArtists: vi.fn(async () => []),
  };
});

async function addArtist(id: string, name: string, titles: string[] = []) {
  await ArtistModel.create({ id, name });
  await TrackModel.create(
    titles.map((title, index) => ({
      id: `${id}-${index}`,
      name: title,
      artists: [id],
      album: "album",
    })),
  );
}

const addPlay = (owner: string, artistId: string, minute: number) =>
  InfosModel.create({
    owner: new Types.ObjectId(owner),
    id: `${artistId}-0`,
    albumId: "album",
    primaryArtistId: artistId,
    artistIds: [artistId],
    durationMs: 60_000,
    played_at: new Date(Date.UTC(2026, 0, 1, 12, minute)),
  });

const deezerTrack = (artistId: number, artist: string, title: string) => ({
  id: 1,
  title,
  title_short: title,
  duration: 180,
  rank: 1,
  artist: { id: artistId, name: artist },
});

test("each genre is known under its own name and has a known parent", () => {
  const names = new Set(allGenres().map((genre) => genre.name));
  for (const { name, parent } of allGenres()) {
    expect(normaliseGenre(name)).toBe(name);
    expect(parent === undefined || names.has(parent)).toBe(true);
  }
});

test.each([
  ["Hip-Hop", "hip hop"],
  ["Rap/Hip Hop", "hip hop"],
  ["Straßenrap", "german street rap"],
  ["German hip-hop", "deutschrap"],
  ["R&B", "r&b"],
  ["drum 'n' bass", "drum and bass"],
  ["obscure cabaret pop", "pop"],
  ["seen live", undefined],
])("reads the tag %s", (tag, genre) => {
  expect(normaliseGenre(tag)).toBe(genre);
});

test("puts a rapper into the scene of the country", () => {
  const tags = {
    musicbrainz: [
      { name: "hip hop", count: 4 },
      { name: "trap", count: 4 },
      { name: "typo", count: 1 },
    ],
  };
  const facts = { tags, germanTitles: 0.5, titles: 10 };
  const genres = directGenres({ ...facts, country: "DE" });
  expect(genres.map((entry) => entry.genre)).toEqual([
    "german trap",
    "deutschrap",
  ]);
  expect(genres.reduce((sum, entry) => sum + entry.weight, 0)).toBeCloseTo(1);
  expect(directGenres({ ...facts, country: "US" })[0]!.genre).toBe("trap");
  // Without a country, the language of the titles decides.
  expect(directGenres(facts)[0]!.genre).toBe("german trap");
  expect(ancestorsOf("german trap")).toEqual(["deutschrap", "hip hop"]);
});

test("does not call lo-fi beats from Germany Deutschrap", () => {
  const genres = directGenres({
    tags: {
      musicbrainz: [
        { name: "lo-fi hip hop", count: 2 },
        { name: "hip hop", count: 2 },
      ],
    },
    country: "DE",
    germanTitles: 0,
    titles: 10,
  });
  expect(genres.map((entry) => entry.genre)).not.toContain("deutschrap");
});

test("finds an artist by Spotify ID and stores tags and neighbours", async () => {
  await addArtist("one", "One", ["Song"]);
  api.getWikidataArtists = vi.fn(async (key) =>
    key === "spotifyId"
      ? [
          {
            wikidataId: "Q1",
            spotifyIds: ["one"],
            deezerIds: ["7"],
            mbids: ["mbid-empty", "mbid-one"],
            genres: ["indie pop"],
            countries: ["CA"],
            languages: ["en"],
          },
        ]
      : [],
  );
  api.getListenBrainzArtists = vi.fn(async () => [
    { artist_mbid: "mbid-empty", name: "One" },
    {
      artist_mbid: "mbid-one",
      name: "One",
      tag: { artist: [{ tag: "dream pop", count: 3 }] },
    },
  ]);
  api.getDeezerRelatedArtists = vi.fn(async () => [{ id: 8, name: "Two" }]);

  await checkArtists(["one"], api);
  await updateGenres();

  expect(await ArtistGenresModel.findOne({ artistId: "one" })).toMatchObject({
    mbid: "mbid-one",
    deezerId: "7",
    country: "CA",
    identity: "spotify-id",
  });
  const genres = await getArtistGenres(["one", "unknown"]);
  expect([...genres.keys()]).toEqual(["one"]);
  expect(genres.get("one")!.map((entry) => entry.genre)).toEqual([
    "dream pop",
    "indie pop",
  ]);
  expect((await getSimilarArtists(["one"])).get("one")).toMatchObject([
    { name: "Two", deezerId: "8" },
  ]);
});

test("trusts a song more than a wrong link to Deezer", async () => {
  await addArtist("one", "One", ["Song"]);
  api.getWikidataArtists = vi.fn(async () => [
    {
      wikidataId: "Q1",
      spotifyIds: ["one"],
      deezerIds: ["7"],
      mbids: [],
      genres: [],
      countries: [],
      languages: [],
    },
  ]);
  api.searchDeezerTracks = vi.fn(async () => [deezerTrack(9, "One", "Song")]);
  await checkArtists(["one"], api);
  expect(await ArtistGenresModel.findOne({ artistId: "one" })).toMatchObject({
    wikidataId: "Q1",
    deezerId: "9",
  });
});

test("does not take a namesake for an artist with a local ID", async () => {
  await addArtist("local-a", "Nova", ["Erster Song", "Zweiter Song"]);
  api.searchDeezerTracks = vi.fn(async (title) =>
    title === "Erster Song"
      ? [deezerTrack(1, "Nova", "Other Song")]
      : [
          deezerTrack(2, "Someone", "Zweiter Song"),
          deezerTrack(3, "NOVA", "Zweiter Song (feat. X)"),
        ],
  );
  api.getMusicBrainzArtistsByUrl = vi.fn(
    async (urls: string[]) =>
      new Map(urls.map((url) => [url, { id: "mbid-nova", name: "Nova" }])),
  );
  await checkArtists(["local-a"], api);
  expect(
    await ArtistGenresModel.findOne({ artistId: "local-a" }),
  ).toMatchObject({
    deezerId: "3",
    mbid: "mbid-nova",
    identity: "deezer-title",
  });
  // Local IDs mean nothing to other services.
  expect(api.getMusicBrainzArtistsByUrl).toHaveBeenCalledTimes(1);
  expect(api.getMusicBrainzArtistsByUrl).toHaveBeenCalledWith([
    "https://www.deezer.com/artist/3",
  ]);
});

test("asks later again for unknown artists, and soon after an outage", async () => {
  await addArtist("one", "One", ["Song"]);
  const { userId } = await createTestUser();
  await addPlay(userId, "one", 0);
  const now = new Date("2026-06-01T00:00:00Z");
  const days = async () => {
    const entry = await ArtistGenresModel.findOne({ artistId: "one" }).lean();
    return (entry!.nextCheckAt.getTime() - now.getTime()) / 86_400_000;
  };

  await checkArtists(["one"], api, now);
  expect(await days()).toBe(7);
  await checkArtists(["one"], api, now);
  expect(await days()).toBe(14);
  expect(await getArtistsToCheck(now)).toEqual([]);

  await ArtistGenresModel.updateOne(
    { artistId: "one" },
    { $set: { mbid: "kept" } },
  );
  api.searchDeezerTracks = vi.fn(async () => {
    throw new Error("down");
  });
  await checkArtists(["one"], api, now);
  expect(await days()).toBe(1);
  expect(await ArtistGenresModel.findOne({ artistId: "one" })).toMatchObject({
    mbid: "kept",
  });
});

test("guesses the genres of an unknown artist from its neighbours", async () => {
  const { userId } = await createTestUser();
  const now = new Date();
  const base = { checkedAt: now, nextCheckAt: now, misses: 0 };
  await ArtistGenresModel.create([
    { ...base, artistId: "unknown", name: "Unknown" },
    { ...base, artistId: "played", name: "Played" },
    {
      ...base,
      artistId: "known",
      name: "Known",
      mbid: "m1",
      tags: { musicbrainz: [{ name: "techno", count: 5 }] },
    },
  ]);
  await ArtistSimilarityModel.create({
    artistId: "unknown",
    edges: [{ name: "Known", mbid: "m1", score: 0.9, source: "listenbrainz" }],
  });
  for (let minute = 0; minute < 20; minute += 1) {
    await addPlay(userId, minute % 2 ? "known" : "played", minute);
  }
  await updateGenres();

  const genres = await getArtistGenres(["unknown", "played", "known"]);
  expect(genres.get("known")![0]).toMatchObject({
    genre: "techno",
    source: "musicbrainz",
  });
  expect(genres.get("unknown")![0]).toMatchObject({
    genre: "techno",
    source: "similar",
  });
  expect(genres.get("played")![0]).toMatchObject({
    genre: "techno",
    source: "listening",
  });
  expect(genres.get("played")![0]!.confidence).toBeLessThan(0.6);
});

test("splits the playing time between genres, in the profile and the map", async () => {
  const { userId } = await createTestUser();
  const genre = (name: string, weight: number) => ({
    genre: name,
    weight,
    source: "musicbrainz" as const,
    confidence: 1,
  });
  const base = { checkedAt: new Date(), nextCheckAt: new Date() };
  await ArtistGenresModel.create([
    {
      ...base,
      artistId: "a",
      name: "A",
      genres: [genre("trap", 0.75), genre("drill", 0.25)],
    },
    { ...base, artistId: "b", name: "B", genres: [genre("techno", 1)] },
  ]);
  for (const [index, artist] of ["a", "a", "b", "unknown"].entries()) {
    await addPlay(userId, artist, index);
  }

  const profile = await getGenreProfile(userId, ALWAYS);
  expect(profile.coverage).toBe(0.75);
  expect(profile.genres).toMatchObject([
    { genre: "trap", durationMs: 90_000, share: 0.5, artistIds: ["a"] },
    { genre: "techno", durationMs: 60_000 },
    { genre: "drill", durationMs: 30_000 },
  ]);
  expect(profile.families[0]).toMatchObject({
    family: "hip-hop",
    durationMs: 120_000,
  });

  const map = await getGenreMap(userId, ALWAYS);
  expect(map.edges).toEqual([{ source: "drill", target: "trap", weight: 1 }]);
  expect(map.nodes).toHaveLength(3);
  for (const { x, y } of map.nodes) {
    expect(Math.abs(x)).toBeLessThanOrEqual(1);
    expect(Math.abs(y)).toBeLessThanOrEqual(1);
  }
  const at = (name: string) => map.nodes.find((n) => n.genre === name)!;
  const distance = (a: string, b: string) =>
    Math.hypot(at(a).x - at(b).x, at(a).y - at(b).y);
  expect(distance("trap", "drill")).toBeLessThan(distance("trap", "techno"));
  expect(await getGenreMap(userId, ALWAYS)).toEqual(map);

  const empty = { start: new Date(0), end: new Date(1) };
  expect(await getGenreProfile(userId, empty)).toMatchObject({ coverage: 0 });
  expect(await getGenreMap(userId, empty)).toEqual({ nodes: [], edges: [] });
});
