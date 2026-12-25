import { afterEach, expect, test, vi } from "vitest";

import { findListenBrainzRecordings } from "./listenBrainzApi";

afterEach(() => vi.unstubAllGlobals());

const songs = [
  { artist: "Nobody", title: "First" },
  { artist: "Somebody", title: "Second" },
];
const match = (index: number) => ({
  index,
  artist_credit_name: "Somebody",
  recording_name: "Second",
  artist_mbids: ["mbid"],
});

const answerWith = (rows: unknown, status = 200) =>
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json(rows, { status })),
  );

test("returns the songs that it found", async () => {
  answerWith([match(1), match(2)]);
  expect(await findListenBrainzRecordings(songs)).toEqual([match(1)]);
});

test("a list of songs that nobody knows is an answer", async () => {
  answerWith([match(2)]);
  expect(await findListenBrainzRecordings(songs)).toEqual([]);
});

test("an answer without the well-known song is a failure", async () => {
  answerWith([]);
  await expect(findListenBrainzRecordings(songs)).rejects.toThrow("well-known");
});

test("an address that is gone is a failure", async () => {
  answerWith({ error: "not found" }, 404);
  await expect(findListenBrainzRecordings(songs)).rejects.toThrow("has no");
});
