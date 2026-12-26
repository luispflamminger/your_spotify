import { expect, test } from "vitest";

import {
  directionOf,
  initialOf,
  isolate,
  isolateAll,
  splitWords,
} from "./bidi";

const FAIRUZ = "فيروز";

test("only names from right to left get marks", () => {
  expect(isolate("Song 1.1")).toBe("Song 1.1");
  expect(isolate("봄날")).toBe("봄날");
  expect(isolate(FAIRUZ)).toBe(`\u2068${FAIRUZ}\u2069`);
  expect(isolate("כוורת")).toContain("\u2068");
});

test("marks the names in an answer, but nothing that is looked up", () => {
  const answer = {
    artistId: FAIRUZ,
    songs: [{ id: FAIRUZ, name: FAIRUZ, plays: 3, album: null }],
  };
  expect(isolateAll(answer)).toEqual({
    artistId: FAIRUZ,
    songs: [{ id: FAIRUZ, name: isolate(FAIRUZ), plays: 3, album: null }],
  });
});

test("the first letter decides in which direction a name is written", () => {
  expect(directionOf(isolate(FAIRUZ))).toBe("rtl");
  expect(directionOf(isolate(`12 (2024) ${FAIRUZ}`))).toBe("rtl");
  expect(directionOf(isolate(`Amr Example ${FAIRUZ}`))).toBeUndefined();
  expect(directionOf("봄날")).toBeUndefined();
  expect(directionOf("1989")).toBeUndefined();
});

test("the first letter is one that everybody can see", () => {
  expect(initialOf(isolate(FAIRUZ))).toBe("ف");
  expect(initialOf("  marble arcade")).toBe("M");
  expect(initialOf("𝔹and")).toBe("𝔹");
  expect(initialOf("")).toBe("");
});

test("the words of a name from right to left stay together", () => {
  const song = isolate("نسم علينا الهوى");
  const parts = splitWords(`${song} takes it`);
  expect(parts.map(({ isName }) => isName)).toEqual([true, false]);
  expect(parts[0]!.words).toHaveLength(3);
  expect(parts[1]!.words.map(({ word }) => word)).toEqual(["takes", "it"]);
  // They come up one after the other.
  expect(parts[1]!.words.map(({ index }) => index)).toEqual([3, 4]);
  expect(splitWords("Paper Lanterns takes it")).toHaveLength(1);
});
