import { expect, test } from "vitest";

import { act } from "../../../test/radar";
import { RadarArtist, RadarIdentity } from "../../database/schemas/radar";
import { pickMainGenres } from "./artists";
import { createMatcher } from "./matching";
import { nameKey } from "./names";

const artist = (name: string, changes: Partial<RadarArtist> = {}) =>
  ({
    artistId: `id-${name}`,
    artistIds: [`id-${name}`],
    name,
    key: nameKey(name),
    score: 60,
    listenedMs: 41 * 3_600_000,
    likedSongs: 0,
    savedAlbums: 0,
    followed: true,
    ...changes,
  }) as RadarArtist;

const match = (
  names: string[],
  artists: RadarArtist[],
  {
    identity = {},
    similar = [],
  }: {
    identity?: Partial<RadarIdentity>;
    similar?: { name: string; similarTo: string[] }[];
  } = {},
) => {
  const result = createMatcher({
    artists,
    identities: new Map(
      artists.map(({ artistId }) => [artistId, identity as RadarIdentity]),
    ),
    profile: {
      genres: [],
      similar: similar.map((entry) => ({
        ...entry,
        key: nameKey(entry.name),
        score: 0.5,
      })),
    },
    genres: new Map(),
  })({ artists: names.map((name) => act(name)) });
  return result?.reasons.map(({ kind, artist: name }) => `${kind} ${name}`);
};

test("matches the full name in any spelling", () => {
  const artists = [artist("Neon Foxes")];
  expect(match(["NEON FOXES", "Paper Moon"], artists)).toEqual([
    "watched Neon Foxes",
  ]);
  expect(match(["The Neon Foxes Tribute"], artists)).toBeUndefined();
});

test("says why", () => {
  const matcher = createMatcher({
    artists: [artist("Neon Foxes")],
    identities: new Map(),
    profile: null,
    genres: new Map(),
  });
  expect(matcher({ artists: [act("Neon Foxes")] })!.reasons[0]!.text).toBe(
    "41 h of listening, followed",
  );
});

test("the ID at JamBase decides when it is known", () => {
  const artists = [artist("Moon", { score: 20 })];
  const own = { jamBaseId: "jambase:moon", namesakes: 3 };
  expect(match(["Moon"], artists, { identity: own })).toEqual(["watched Moon"]);
  const other = { jamBaseId: "jambase:1" };
  expect(match(["Moon"], artists, { identity: other })).toBeUndefined();
});

test("a short name needs a clear favourite", () => {
  expect(match(["OC"], [artist("OC", { score: 20 })])).toEqual(["namesake OC"]);
  expect(match(["OC"], [artist("OC", { score: 80 })])).toEqual(["watched OC"]);
});

test("another known act with the name makes it uncertain", () => {
  const artists = [artist("Paper Moon", { score: 20 })];
  expect(
    match(["Paper Moon"], artists, { identity: { namesakes: 1 } }),
  ).toEqual(["namesake Paper Moon"]);
});

test("leaves out muted artists, also as a suggestion", () => {
  const artists = [artist("Neon Foxes", { choice: "muted" })];
  const similar = [{ name: "Neon Foxes", similarTo: ["Paper Moon"] }];
  expect(match(["Neon Foxes"], artists, { similar })).toBeUndefined();
});

test("suggests artists that the user plays from time to time", () => {
  expect(match(["Neon Foxes"], [artist("Neon Foxes", { score: 9 })])).toEqual([
    "known Neon Foxes",
  ]);
  const rare = artist("Neon Foxes", { score: 1 });
  expect(match(["Neon Foxes"], [rare])).toBeUndefined();
});

test("suggests similar artists", () => {
  const similar = [{ name: "Neon Foxes", similarTo: ["Paper Moon"] }];
  expect(match(["Neon Foxes"], [], { similar })).toEqual([
    "similar Neon Foxes",
  ]);
});

test("listeners of one genre and of everything have main genres", () => {
  const pick = (...shares: number[]) =>
    pickMainGenres(shares.map((share) => ({ share }))).length;
  expect(pick(0.7, 0.2, 0.03, 0.02)).toBe(2);
  expect(pick(0.05, 0.04, 0.03, 0.025, 0.01)).toBe(4);
  expect(pick(0.02, 0.02, 0.001)).toBe(2);
  expect(pick()).toBe(0);
});
