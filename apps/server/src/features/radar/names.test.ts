import { describe, expect, test } from "vitest";

import { isSameVenue, nameKey, parseLineUp, readTitle } from "./names";
import { isNewEdition, releaseKey } from "./releaseTitles";

const parse = (title: string, known: string[] = []) => {
  const keys = new Set(known.map(nameKey));
  return parseLineUp(title, (key) => keys.has(key)).map(
    ({ name, role }) => `${role}: ${name}`,
  );
};

describe("nameKey", () => {
  test.each([
    ["NEON FOXES", "Neon Foxes"],
    ["Björn & die Bären", "Bjorn und die Baren"],
    ["Ca$h Mule", "cash mule"],
    ["The K.I.T.E.", "The KITE"],
  ])("%s is %s", (a, b) => {
    expect(nameKey(a)).toBe(nameKey(b));
  });

  test("keeps names of symbols apart", () => {
    expect(nameKey("!!!")).not.toBe(nameKey("???"));
  });

  test("does not match a part of a name", () => {
    expect(nameKey("Foxes")).not.toBe(nameKey("Neon Foxes"));
  });
});

describe("readTitle", () => {
  test.each([
    ["Neon Foxes", { title: "Neon Foxes" }],
    ["AUSVERKAUFT: Neon Foxes", { title: "Neon Foxes", tickets: "sold-out" }],
    ["Neon Foxes - ABGESAGT", { title: "Neon Foxes", status: "cancelled" }],
    ["Neon Foxes (verschoben)", { title: "Neon Foxes", status: "postponed" }],
  ])("%s", (text, expected) => {
    expect(readTitle(text)).toMatchObject(expected);
  });
});

describe("parseLineUp", () => {
  test("reads support acts", () => {
    expect(parse("Neon Foxes + Support: Paper Moon")).toEqual([
      "main: Neon Foxes",
      "support: Paper Moon",
    ]);
  });

  test("drops the name of the tour and the band", () => {
    expect(parse("Anna Vogel & Band - Winter Tour 2027")).toEqual([
      "main: Anna Vogel",
    ]);
  });

  test("splits a name with & only when nobody has it", () => {
    expect(parse("Salt & Pine")).toEqual(["main: Salt", "main: Pine"]);
    expect(parse("Salt & Pine", ["Salt & Pine"])).toEqual([
      "main: Salt & Pine",
    ]);
    expect(
      parse("Salt, Pine & Sky + Paper Moon", ["Salt, Pine & Sky"]),
    ).toEqual(["main: Salt, Pine & Sky", "main: Paper Moon"]);
  });
});

test("knows short names of venues", () => {
  expect(isSameVenue("Kulturhalle", "Kulturhalle Berlin")).toBe(true);
  expect(isSameVenue("Halle 1", "Halle 2")).toBe(false);
});

test("versions of one release have the same key", () => {
  const key = releaseKey("Glass Rivers");
  expect(releaseKey("Glass Rivers (Deluxe Edition)")).toBe(key);
  expect(releaseKey("Glass Rivers (feat. Paper Moon)")).toBe(key);
  expect(releaseKey("Glass Rivers II")).not.toBe(key);
  expect(isNewEdition("Glass Rivers (10 Year Anniversary Edition)")).toBe(true);
  expect(isNewEdition("Glass Rivers")).toBe(false);
});
