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
import { RefusedError } from "../../tools/apis/openDataClient";
import {
  checkArtists,
  checkInDeezer,
  enrichArtists,
  getArtistsToCheck,
  Sources,
} from "./enrichment";
import {
  getArtistGenres,
  getGenreMap,
  getGenreProfile,
  getSimilarArtists,
} from "./index";
import { collectGenres } from "./jobs";
import { updateGenres } from "./update";

const ALWAYS = { start: new Date(0), end: new Date("2100-01-01") };

let api: Sources;

beforeEach(() => {
  api = {
    getDeezerAlbumGenres: vi.fn(async () => []),
    getDeezerRelatedArtists: vi.fn(async () => []),
    searchDeezerTracks: vi.fn(async () => []),
    getListenBrainzArtists: vi.fn(async () => []),
    getListenBrainzSimilarArtists: vi.fn(async () => []),
    findListenBrainzRecordings: vi.fn(async () => []),
    getListenBrainzCountries: vi.fn(async () => new Map()),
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

const wikidataEntry = {
  wikidataId: "Q1",
  spotifyIds: [] as string[],
  deezerIds: [] as string[],
  mbids: [] as string[],
  genres: [] as string[],
  countries: [] as string[],
  languages: [] as string[],
};

/** Lets ListenBrainz know songs, with the MusicBrainz IDs of the artists. */
const knowSongs = (
  songs: { artist: string; title: string; mbids: string[]; asked?: string }[],
) =>
  vi.fn(async (asked: { artist: string; title: string }[]) =>
    asked.flatMap(({ artist, title }, index) => {
      const song = songs.find(
        (entry) =>
          (entry.asked ?? entry.artist) === artist && entry.title === title,
      );
      return song
        ? [
            {
              index,
              artist_credit_name: song.artist,
              recording_name: title,
              artist_mbids: song.mbids,
            },
          ]
        : [];
    }),
  );

const stored = (artistId: string) =>
  ArtistGenresModel.findOne({ artistId }).lean();

test("finds an artist by Spotify ID and stores tags and neighbours", async () => {
  await addArtist("one", "One", ["Song"]);
  api.getWikidataArtists = vi.fn(async (key) =>
    key === "spotifyId"
      ? [
          {
            ...wikidataEntry,
            spotifyIds: ["one"],
            deezerIds: ["7"],
            mbids: ["mbid-empty", "mbid-one"],
            genres: ["indie pop"],
            countries: ["CA"],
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
  api.getListenBrainzSimilarArtists = vi.fn(async () => [
    {
      artist_mbid: "mbid-two",
      name: "Two",
      score: 9,
      reference_mbid: "mbid-one",
    },
  ]);

  await checkArtists(["one"], api);
  await updateGenres();

  expect(await stored("one")).toMatchObject({
    mbid: "mbid-one",
    deezerId: "7",
    country: "CA",
    region: "english",
    identity: "spotify-id",
    needsDeezer: false,
  });
  const genres = await getArtistGenres(["one", "unknown"]);
  expect([...genres.keys()]).toEqual(["one"]);
  expect(genres.get("one")!.map((entry) => entry.genre)).toEqual([
    "dream pop",
    "indie pop",
  ]);
  expect((await getSimilarArtists(["one"])).get("one")).toMatchObject([
    { name: "Two", mbid: "mbid-two" },
  ]);
});

test("finds artists by their songs, all in one request", async () => {
  await addArtist("local-a", "Nova", [
    "First Song - Remastered 2011",
    "Second",
  ]);
  await addArtist("b", "Beyoncé", ["Halo Effect"]);
  api.findListenBrainzRecordings = knowSongs([
    { artist: "Nova", title: "First Song", mbids: ["mbid-nova"] },
    { artist: "Nova", title: "Second", mbids: ["mbid-nova"] },
    // The main artist is the first one of a song with a guest.
    {
      artist: "Beyonce feat. Guest",
      asked: "Beyoncé",
      title: "Halo Effect",
      mbids: ["mbid-b", "mbid-guest"],
    },
  ]);
  api.getListenBrainzCountries = vi.fn(
    async () => new Map([["mbid-nova", "SE"]]),
  );
  await checkArtists(["local-a", "b"], api);
  expect(await stored("local-a")).toMatchObject({
    mbid: "mbid-nova",
    country: "SE",
    identity: "title",
  });
  expect(await stored("b")).toMatchObject({ mbid: "mbid-b" });
  expect(api.findListenBrainzRecordings).toHaveBeenCalledTimes(1);
  // Local IDs mean nothing to other services.
  expect(api.getWikidataArtists).toHaveBeenCalledWith("spotifyId", ["b"]);
});

test("does not take a namesake for the artist", async () => {
  const add = (id: string, name: string, titles: string[]) =>
    addArtist(id, name, titles);
  await add("local-1", "Nova", ["Song One", "Song Two"]);
  await add("local-2", "Echo", ["Intro"]);
  await add("local-3", "Ann & Bo", ["Song Three"]);
  await add("local-4", "Mira", ["Song Four"]);
  api.findListenBrainzRecordings = knowSongs([
    // Two artists with one song each.
    { artist: "Nova", title: "Song One", mbids: ["nova-1"] },
    { artist: "Nova", title: "Song Two", mbids: ["nova-2"] },
    // Every second album has such a song.
    { artist: "Echo", title: "Intro", mbids: ["echo"] },
    // A duo is not its first member.
    { artist: "Ann & Bo", title: "Song Three", mbids: ["ann", "bo"] },
    // Not the name that was asked for.
    { artist: "Mirage", asked: "Mira", title: "Song Four", mbids: ["mirage"] },
  ]);
  await checkArtists(["local-1", "local-2", "local-3", "local-4"], api);
  expect(await ArtistGenresModel.distinct("mbid")).toEqual([]);
});

test("trusts several songs more than a wrong link in Wikidata", async () => {
  await addArtist("one", "One", ["Song One", "Song Two"]);
  await addArtist("two", "Two", ["Song One"]);
  const link = (id: string) => ({
    ...wikidataEntry,
    spotifyIds: [id],
    mbids: [`link-${id}`],
    genres: ["techno"],
  });
  api.getWikidataArtists = vi.fn(async (key) =>
    key === "spotifyId" ? [link("one"), link("two")] : [],
  );
  api.findListenBrainzRecordings = knowSongs([
    { artist: "One", title: "Song One", mbids: ["song-one"] },
    { artist: "One", title: "Song Two", mbids: ["song-one"] },
    { artist: "Two", title: "Song One", mbids: ["song-two"] },
  ]);
  await checkArtists(["one", "two"], api);
  const one = await stored("one");
  expect(one).toMatchObject({ mbid: "song-one" });
  expect(one!.tags?.wikidata).toBeUndefined();
  // A single song is weaker than the link.
  expect(await stored("two")).toMatchObject({ mbid: "link-two" });
});

test("asks Deezer only about artists that the others do not describe", async () => {
  await addArtist("known", "Known", ["Song Known"]);
  await addArtist("vague", "Vague", ["Song Vague"]);
  await addArtist("local-x", "Nova", ["Erster Song", "Zweiter Song"]);
  const { userId } = await createTestUser();
  for (const [index, id] of ["known", "vague", "local-x"].entries()) {
    await addPlay(userId, id, index);
  }
  api.findListenBrainzRecordings = knowSongs([
    { artist: "Known", title: "Song Known", mbids: ["known"] },
    { artist: "Vague", title: "Song Vague", mbids: ["vague"] },
  ]);
  api.getListenBrainzArtists = vi.fn(async (mbids: string[]) =>
    mbids.map((mbid) => ({
      artist_mbid: mbid,
      name: mbid,
      rels: { "free streaming": "https://www.deezer.com/artist/5" },
      tag: {
        artist: [
          { tag: mbid === "known" ? "minimal techno" : "electronic", count: 2 },
        ],
      },
    })),
  );
  api.getListenBrainzSimilarArtists = vi.fn(async (mbids: string[]) =>
    mbids.map((mbid) => ({
      artist_mbid: "other",
      name: "Other",
      score: 1,
      reference_mbid: mbid,
    })),
  );
  // A namesake in Deezer has another song.
  api.searchDeezerTracks = vi.fn(async (title) =>
    title === "Erster Song"
      ? [deezerTrack(1, "Nova", "Other Song")]
      : [
          deezerTrack(2, "Someone", "Zweiter Song"),
          deezerTrack(3, "NOVA", "Zweiter Song (feat. X)"),
        ],
  );
  api.getDeezerRelatedArtists = vi.fn(async () => [{ id: 8, name: "Near" }]);
  api.getDeezerAlbumGenres = vi.fn(async () => [{ name: "rap", count: 2 }]);
  // The entry in Wikidata has no Spotify ID, but one of Deezer.
  api.getWikidataArtists = vi.fn(async (key) =>
    key === "deezerId"
      ? [{ ...wikidataEntry, deezerIds: ["3"], mbids: ["mbid-nova"] }]
      : [],
  );

  const { left, leftForDeezer } = await enrichArtists({ maxMs: 60_000, api });
  expect({ left, leftForDeezer }).toEqual({ left: 0, leftForDeezer: 0 });
  expect(
    vi
      .mocked(api.getDeezerRelatedArtists)
      .mock.calls.map(([id]) => id)
      .sort(),
  ).toEqual(["3", "5"]);
  expect(await stored("local-x")).toMatchObject({
    deezerId: "3",
    mbid: "mbid-nova",
    identity: "deezer-title",
    tags: { deezer: [{ name: "rap", count: 2 }] },
  });
  const vague = await ArtistSimilarityModel.findOne({ artistId: "vague" });
  expect(vague!.edges.map((edge) => edge.name).sort()).toEqual([
    "Near",
    "Other",
  ]);
});

const NOW = new Date("2026-06-01T00:00:00Z");
const hoursToNextCheck = async (artistId: string) =>
  ((await stored(artistId))!.nextCheckAt.getTime() - NOW.getTime()) / 3_600_000;

test("asks later again for unknown artists", async () => {
  await addArtist("one", "One", ["Song"]);
  const { userId } = await createTestUser();
  await addPlay(userId, "one", 0);
  await checkArtists(["one"], api, NOW);
  expect(await hoursToNextCheck("one")).toBe(7 * 24);
  await checkArtists(["one"], api, NOW);
  expect(await hoursToNextCheck("one")).toBe(14 * 24);
  expect(await getArtistsToCheck(NOW)).toEqual([]);
});

test.each([
  "findListenBrainzRecordings",
  "getWikidataArtists",
  "getListenBrainzArtists",
  "getListenBrainzCountries",
  "getListenBrainzSimilarArtists",
] as const)("an outage of %s does not count as an answer", async (source) => {
  await addArtist("one", "One", ["Song One"]);
  await ArtistGenresModel.create({
    artistId: "one",
    name: "One",
    mbid: "kept",
    country: "SE",
    tags: { musicbrainz: [{ name: "techno", count: 1 }] },
    checkedAt: NOW,
    nextCheckAt: NOW,
    misses: 1,
  });
  await ArtistSimilarityModel.create({
    artistId: "one",
    edges: [{ name: "Two", mbid: "two", score: 1, source: "listenbrainz" }],
  });
  if (source !== "findListenBrainzRecordings") {
    api.findListenBrainzRecordings = knowSongs([
      { artist: "One", title: "Song One", mbids: ["kept"] },
    ]);
  }
  api[source] = vi.fn(async () => {
    throw new Error("down");
  });
  const { outcome } = await checkArtists(["one"], api, NOW);
  // Without Wikidata, the others still find most artists.
  expect(outcome).toBe(source === "getWikidataArtists" ? "answered" : "down");
  expect(await hoursToNextCheck("one")).toBeLessThan(24);
  const entry = await stored("one");
  expect(entry).toMatchObject({ mbid: "kept", country: "SE" });
  expect(entry!.misses).toBeLessThanOrEqual(1);
  if (source === "getListenBrainzArtists") {
    expect(entry!.tags.musicbrainz).toHaveLength(1);
  }
  const similarity = await ArtistSimilarityModel.findOne({ artistId: "one" });
  expect(similarity!.edges).toHaveLength(1);
});

test("repeats the same artists after an outage", async () => {
  await addArtist("one", "One", ["Song One"]);
  const { userId } = await createTestUser();
  await addPlay(userId, "one", 0);
  const find = knowSongs([{ artist: "One", title: "Song One", mbids: ["m"] }]);
  api.findListenBrainzRecordings = vi
    .fn(find)
    .mockRejectedValueOnce(new Error("bad gateway"));
  await enrichArtists({ maxMs: 60_000, api, outagePauseMs: 0 });
  expect(await stored("one")).toMatchObject({ mbid: "m" });

  // When it stays down, the run goes on without it.
  await ArtistGenresModel.deleteMany();
  api.findListenBrainzRecordings = vi.fn(async () => {
    throw new Error("down");
  });
  const result = await enrichArtists({ maxMs: 60_000, api, outagePauseMs: 0 });
  expect(result).toMatchObject({ checked: 2, leftForListenBrainz: 1 });
  expect(api.findListenBrainzRecordings).toHaveBeenCalledTimes(3);
  expect(api.searchDeezerTracks).toHaveBeenCalled();
});

const refuse = () =>
  vi.fn(async () => {
    throw new RefusedError("refused");
  });

/** 250 played artists: Wikidata knows each second one, Deezer each fifth. */
async function addManyArtists() {
  const { userId } = await createTestUser();
  const ids = Array.from({ length: 250 }, (_, index) => `many-${index}`);
  await ArtistModel.create(ids.map((id) => ({ id, name: `Name ${id}` })));
  await TrackModel.create(
    ids.map((id) => ({
      id: `${id}-0`,
      name: `Song ${id}`,
      artists: [id],
      album: "album",
    })),
  );
  await InfosModel.insertMany(
    ids.map((id, index) => ({
      owner: userId,
      id: `${id}-0`,
      albumId: "album",
      primaryArtistId: id,
      artistIds: [id],
      durationMs: 60_000,
      // One day between them, so that they do not count as played together.
      played_at: new Date(Date.UTC(2025, 0, 1 + index)),
    })),
  );
  const numberOf = (text: string) => Number(/many-(\d+)/.exec(text)![1]);
  const inWikidata = ids.filter((id) => numberOf(id) % 2 === 0);
  const inDeezer = ids.filter((id) => numberOf(id) % 5 === 0);
  api.getWikidataArtists = vi.fn(async (key: string, asked: string[]) =>
    key === "spotifyId"
      ? asked
          .filter((id) => inWikidata.includes(id))
          .map((id) => ({
            ...wikidataEntry,
            wikidataId: `Q-${id}`,
            spotifyIds: [id],
            genres: ["techno"],
          }))
      : [],
  );
  api.searchDeezerTracks = vi.fn(async (title, artist) => {
    const id = numberOf(title);
    return id % 5 === 0 ? [deezerTrack(id + 1, artist, title)] : [];
  });
  api.getDeezerAlbumGenres = vi.fn(async () => [{ name: "jazz", count: 1 }]);
  return { ids, known: new Set([...inWikidata, ...inDeezer]) };
}

test("a refusal of ListenBrainz does not stop the other sources", async () => {
  const { ids, known } = await addManyArtists();
  const listenBrainz = { ...api };
  api.findListenBrainzRecordings = refuse();
  api.getListenBrainzArtists = refuse();
  api.getListenBrainzCountries = refuse();
  api.getListenBrainzSimilarArtists = refuse();
  // A pause would take longer than the test may.
  const result = await collectGenres({ maxMs: 600_000, api });
  expect(result).toMatchObject({
    left: 0,
    leftForDeezer: 0,
    leftForListenBrainz: 250,
  });
  expect((await getArtistGenres(ids)).size).toBe(known.size);
  expect(api.findListenBrainzRecordings).toHaveBeenCalledTimes(1);

  // The next run asks once more, and does not repeat the rest.
  vi.mocked(api.searchDeezerTracks).mockClear();
  expect(await enrichArtists({ maxMs: 600_000, api })).toMatchObject({
    checked: 0,
    leftForListenBrainz: 250,
  });
  expect(api.findListenBrainzRecordings).toHaveBeenCalledTimes(2);
  expect(api.searchDeezerTracks).not.toHaveBeenCalled();

  // It answers again: all artists get their turn, and keep what they have.
  Object.assign(api, {
    getListenBrainzArtists: listenBrainz.getListenBrainzArtists,
    getListenBrainzCountries: listenBrainz.getListenBrainzCountries,
    getListenBrainzSimilarArtists: listenBrainz.getListenBrainzSimilarArtists,
    findListenBrainzRecordings: knowSongs(
      ids.map((id) => ({
        artist: `Name ${id}`,
        title: `Song ${id}`,
        mbids: [`mbid-${id}`],
      })),
    ),
  });
  expect(await enrichArtists({ maxMs: 600_000, api })).toMatchObject({
    checked: 250,
    leftForListenBrainz: 0,
  });
  expect(api.searchDeezerTracks).not.toHaveBeenCalled();
  expect(await stored("many-10")).toMatchObject({
    mbid: "mbid-many-10",
    tags: { wikidata: [{ name: "techno" }], deezer: [{ name: "jazz" }] },
  });
});

test("a refusal keeps better data than that of the other sources", async () => {
  await addArtist("one", "One", ["Song One"]);
  await ArtistGenresModel.create({
    artistId: "one",
    name: "One",
    mbid: "by-songs",
    identity: "title",
    country: "SE",
    tags: { musicbrainz: [{ name: "techno", count: 1 }] },
    checkedAt: NOW,
    nextCheckAt: NOW,
  });
  // The link leads to a namesake, and the country is that of the passport.
  const entry = { ...wikidataEntry, countries: ["US"], genres: ["country"] };
  api.getWikidataArtists = vi.fn(async (key) => [
    key === "spotifyId"
      ? { ...entry, spotifyIds: ["one"], mbids: ["namesake"] }
      : { ...entry, genres: ["minimal techno"], mbids: ["by-songs"] },
  ]);
  api.findListenBrainzRecordings = refuse();
  api.getListenBrainzArtists = refuse();
  api.getListenBrainzCountries = refuse();
  const { outcome } = await checkArtists(["one"], api, NOW);
  expect(outcome).toBe("refused");
  expect(await stored("one")).toMatchObject({
    mbid: "by-songs",
    identity: "title",
    country: "SE",
    misses: 0,
    needsListenBrainz: true,
    tags: {
      musicbrainz: [{ name: "techno" }],
      wikidata: [{ name: "minimal techno" }],
    },
  });
});

test("Deezer does not delay the next question to a source that was down", async () => {
  await addArtist("one", "One", ["Song"]);
  api.getWikidataArtists = refuse();
  await checkArtists(["one"], api, NOW);
  expect(await hoursToNextCheck("one")).toBe(24);
  api.getWikidataArtists = vi.fn(async () => []);
  await checkInDeezer(["one"], api, NOW);
  expect(await hoursToNextCheck("one")).toBe(24);
});

test("a refusal of Deezer ends its part at once", async () => {
  await addManyArtists();
  api.searchDeezerTracks = refuse();
  // Without a refusal, there would be a pause of minutes.
  const result = await enrichArtists({ maxMs: 600_000, api });
  expect(result).toMatchObject({ left: 0, leftForDeezer: 250 });
  expect(api.searchDeezerTracks).toHaveBeenCalledTimes(1);
});

test("an artist whose lookup in Deezer fails stays in the queue", async () => {
  await addArtist("one", "One", ["Song"]);
  const { userId } = await createTestUser();
  await addPlay(userId, "one", 0);
  await checkArtists(["one"], api);
  api.searchDeezerTracks = vi.fn(async () => {
    throw new Error("quota");
  });
  await checkInDeezer(["one"], api);
  expect(await stored("one")).toMatchObject({ needsDeezer: true });
});

test("asks again about artists that an older version checked", async () => {
  await addArtist("old", "Old", ["Song Old"]);
  const { userId } = await createTestUser();
  await addPlay(userId, "old", 0);
  await ArtistGenresModel.create({
    artistId: "old",
    name: "Old",
    deezerId: "4",
    tags: { deezer: [{ name: "rock", count: 9 }] },
    checkedAt: new Date(),
    nextCheckAt: new Date(Date.now() + 86_400_000),
    misses: 0,
  });
  await ArtistSimilarityModel.create({
    artistId: "old",
    edges: [{ name: "Near", deezerId: "8", score: 0.9, source: "deezer" }],
  });
  api.findListenBrainzRecordings = knowSongs([
    { artist: "Old", title: "Song Old", mbids: ["mbid-old"] },
  ]);
  api.getListenBrainzSimilarArtists = vi.fn(async () => [
    { artist_mbid: "x", name: "X", score: 1, reference_mbid: "mbid-old" },
  ]);
  expect(await getArtistsToCheck()).toEqual(["old"]);
  await enrichArtists({ maxMs: 60_000, api });
  expect(await getArtistsToCheck()).toEqual([]);
  // The answers of Deezer stay, and nobody asks it again.
  expect(await stored("old")).toMatchObject({
    mbid: "mbid-old",
    deezerId: "4",
    tags: { deezer: [{ name: "rock" }] },
    needsDeezer: false,
  });
  const { edges } = (await ArtistSimilarityModel.findOne({
    artistId: "old",
  }).lean())!;
  expect(edges.map((edge) => edge.source).sort()).toEqual([
    "deezer",
    "listenbrainz",
  ]);
  expect(api.searchDeezerTracks).not.toHaveBeenCalled();
});

test("genres are there after the first batch, most played artists first", async () => {
  const { userId } = await createTestUser();
  await addArtist("top", "Top", ["Song Top"]);
  for (let minute = 0; minute < 3; minute += 1) {
    await addPlay(userId, "top", minute);
  }
  for (let i = 0; i < 120; i += 1) {
    await ArtistModel.create({ id: `rare-${i}`, name: `Rare ${i}` });
    await addPlay(userId, `rare-${i}`, i + 10);
  }
  api.findListenBrainzRecordings = knowSongs([
    { artist: "Top", title: "Song Top", mbids: ["top"] },
  ]);
  api.getListenBrainzArtists = vi.fn(async () => [
    {
      artist_mbid: "top",
      name: "Top",
      tag: { artist: [{ tag: "techno", count: 2 }] },
    },
  ]);
  let atSecondBatch: string[] | undefined;
  api.getWikidataArtists = vi.fn(async (key, ids) => {
    if (key === "spotifyId" && !ids.includes("top")) {
      const genres = await getArtistGenres(["top"]);
      atSecondBatch = genres.get("top")?.map((entry) => entry.genre);
    }
    return [];
  });
  const result = await collectGenres({ maxMs: 60_000, api });
  expect(atSecondBatch).toEqual(["techno"]);
  expect(result).toMatchObject({ left: 0, artists: 121 });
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

test("guesses the region of an artist only when its neighbours agree", async () => {
  const now = new Date();
  const base = { checkedAt: now, nextCheckAt: now, misses: 0 };
  const from = (artistId: string, country?: string) => ({
    ...base,
    artistId,
    name: artistId,
    mbid: artistId,
    country,
    tags: { musicbrainz: [{ name: "pop", count: 5 }] },
  });
  await ArtistGenresModel.create([
    from("KR1", "KR"),
    from("KR2", "KR"),
    from("FR1", "FR"),
    from("agreed"),
    from("mixed"),
  ]);
  const edgesTo = (...mbids: string[]) =>
    mbids.map((mbid) => ({
      name: mbid,
      mbid,
      score: 0.9,
      source: "listenbrainz" as const,
    }));
  await ArtistSimilarityModel.create([
    { artistId: "agreed", edges: edgesTo("KR1", "KR2") },
    { artistId: "mixed", edges: edgesTo("KR1", "FR1") },
  ]);
  await updateGenres();

  const regions = new Map(
    (await ArtistGenresModel.find().lean()).map((a) => [a.artistId, a.region]),
  );
  expect(regions.get("KR1")).toBeTruthy();
  expect(regions.get("agreed")).toBe(regions.get("KR1"));
  expect(regions.get("mixed")).toBeUndefined();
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
