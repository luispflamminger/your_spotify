import { expect, test } from "vitest";

import { RadarArtist, RadarIdentity } from "../../database/schemas/radar";
import { createMatcher } from "./matching";
import { nameKey, parseLineUp } from "./names";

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
  title: string,
  artists: RadarArtist[],
  {
    identity = {},
    mbid,
    similar = [],
  }: {
    identity?: Partial<RadarIdentity>;
    mbid?: string;
    similar?: { name: string; similarTo: string[] }[];
  } = {},
) => {
  const acts = parseLineUp(title, (key) =>
    artists.some((entry) => entry.key === key),
  ).map((act) => ({ ...act, mbid }));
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
  })({ artists: acts });
  return result?.reasons.map(({ kind, artist: name }) => `${kind} ${name}`);
};

test("matches the full name in any spelling", () => {
  const artists = [artist("Neon Foxes")];
  expect(match("NEON FOXES + Paper Moon", artists)).toEqual([
    "watched Neon Foxes",
  ]);
  expect(match("The Neon Foxes Tribute", artists)).toBeUndefined();
});

test("says why", () => {
  const matcher = createMatcher({
    artists: [artist("Neon Foxes")],
    identities: new Map(),
    profile: null,
    genres: new Map(),
  });
  const acts = parseLineUp("Neon Foxes", () => false);
  expect(matcher({ artists: acts })!.reasons[0]!.text).toBe(
    "41 h of listening, followed",
  );
});

test("the MusicBrainz ID decides when both have one", () => {
  const artists = [artist("Moon", { score: 90 })];
  const identity = { mbid: "a" };
  expect(match("Moon", artists, { identity, mbid: "a" })).toEqual([
    "watched Moon",
  ]);
  expect(match("Moon", artists, { identity, mbid: "b" })).toBeUndefined();
});

test("a short name needs a clear favourite", () => {
  expect(match("OC", [artist("OC", { score: 20 })])).toEqual(["namesake OC"]);
  expect(match("OC", [artist("OC", { score: 80 })])).toEqual(["watched OC"]);
});

test("another known act with the name makes it uncertain", () => {
  const artists = [artist("Paper Moon", { score: 20 })];
  expect(match("Paper Moon", artists, { identity: { namesakes: 1 } })).toEqual([
    "namesake Paper Moon",
  ]);
});

test("leaves out muted artists, also as a suggestion", () => {
  const artists = [artist("Neon Foxes", { choice: "muted" })];
  const similar = [{ name: "Neon Foxes", similarTo: ["Paper Moon"] }];
  expect(match("Neon Foxes", artists, { similar })).toBeUndefined();
});

test("suggests similar artists", () => {
  const similar = [{ name: "Neon Foxes", similarTo: ["Paper Moon"] }];
  expect(match("Neon Foxes", [], { similar })).toEqual(["similar Neon Foxes"]);
});
