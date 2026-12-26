import { describe, expect, test } from "vitest";

import { nameKey } from "./names";
import { isNewEdition, releaseKey } from "./releaseTitles";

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

test("versions of one release have the same key", () => {
  const key = releaseKey("Glass Rivers");
  expect(releaseKey("Glass Rivers (Deluxe Edition)")).toBe(key);
  expect(releaseKey("Glass Rivers (feat. Paper Moon)")).toBe(key);
  expect(releaseKey("Glass Rivers II")).not.toBe(key);
  expect(isNewEdition("Glass Rivers (10 Year Anniversary Edition)")).toBe(true);
  expect(isNewEdition("Glass Rivers")).toBe(false);
});
