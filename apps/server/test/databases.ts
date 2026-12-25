import { randomUUID } from "crypto";

const PREFIX = "ys_test_";
// Much longer than a test run, because other runs can use the same server.
const STALE_MS = 60 * 60 * 1000;

/** Each test file has its own database. The name says when it started. */
export const testDatabaseName = () =>
  `${PREFIX}${Date.now()}_${randomUUID().slice(0, 8)}`;

export function isStaleTestDatabase(name: string) {
  const startedAt = new RegExp(`^${PREFIX}(\\d+)_`).exec(name)?.[1];
  return startedAt !== undefined && Date.now() - Number(startedAt) > STALE_MS;
}
