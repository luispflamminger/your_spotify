import { readdir } from "node:fs/promises";

import { expect, test, vi } from "vitest";

test("mongoose has no warning about the schemas", async () => {
  const warn = vi.spyOn(process, "emitWarning").mockImplementation(() => {});
  // The setup of the tests has loaded them already.
  vi.resetModules();
  const files = await readdir(import.meta.dirname);
  for (const file of files.filter((name) => !name.includes(".test."))) {
    await import(`./${file}`);
  }
  expect(warn.mock.calls.map(([warning]) => String(warning))).toEqual([]);
});
