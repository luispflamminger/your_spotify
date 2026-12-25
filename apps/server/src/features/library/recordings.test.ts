import { expect, test } from "vitest";

import { groupSameRecordings, normaliseTitle, songKey } from "./recordings";

test.each([
  ["Song (feat. Somebody)", "Song"],
  ["Song [with Somebody & Friends]", "Song"],
  ["Song feat. Somebody", "Song"],
  ["Song - Remastered 2011", "Song"],
  ["Song - 2011 Remaster", "Song"],
  ["Song (Remastered)", "Song"],
  ["Song - Single Version", "Song"],
  ["Song - Original Mix", "Song"],
  ["Song (Deluxe Edition)", "Song"],
  ["Déjà Vu!", "deja vu"],
  ["Don’t Stop", "Don't stop"],
])("%s is the same song as %s", (a, b) => {
  expect(normaliseTitle(a)).toBe(normaliseTitle(b));
});

test.each([
  ["Song - Live", "Song"],
  ["Song (Acoustic Version)", "Song"],
  ["Song - Somebody Remix", "Song"],
  ["Song - Extended Mix", "Song"],
  ["Song (Part 2)", "Song"],
  ["Song - Instrumental", "Song"],
  ["1999", "2001"],
  ["?", "!"],
  ["Дорога", "Река"],
])("%s is another song than %s", (a, b) => {
  expect(normaliseTitle(a)).not.toBe(normaliseTitle(b));
});

const track = (
  id: string,
  name: string,
  {
    artist = "Artist",
    durationMs = 200_000,
    isrc = undefined as string | undefined,
  } = {},
) => ({
  id,
  name,
  durationMs,
  isrc,
  artists: [{ id: `id of ${artist}`, name: artist }],
});

test("groups releases of one recording", () => {
  const groups = groupSameRecordings([
    track("album", "Song", { isrc: "A" }),
    track("other", "Other song"),
    track("single", "Song - Single Version", { durationMs: 201_500 }),
    track("same-code", "Renamed", { isrc: "A", durationMs: 100_000 }),
    track("long", "Song", { durationMs: 320_000 }),
    track("cover", "Song", { artist: "Somebody" }),
  ]);
  expect(groups.map((group) => group.map(({ id }) => id))).toEqual([
    ["album", "single", "same-code"],
  ]);
});

test("the song key needs no artist", () => {
  expect(songKey({ id: "1", name: "Song", artists: [] })).toBe("|song");
});

test("songs without a name are never the same song", () => {
  const nameless = (id: string, name: string | null) =>
    track(id, name as string);
  expect(
    groupSameRecordings([
      nameless("a", null),
      nameless("b", null),
      nameless("c", ""),
      nameless("d", "Unknown song"),
      nameless("e", "Unknown song"),
    ]),
  ).toEqual([]);
});
