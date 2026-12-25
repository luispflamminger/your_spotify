import { expect, test } from "vitest";

import { initialOf, isolate, isolateAll } from "./bidi";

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

test("the first letter is one that everybody can see", () => {
  expect(initialOf(isolate(FAIRUZ))).toBe("ف");
  expect(initialOf("  marble arcade")).toBe("M");
  expect(initialOf("𝔹and")).toBe("𝔹");
  expect(initialOf("")).toBe("");
});
