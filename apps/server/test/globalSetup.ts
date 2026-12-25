import { MongoClient } from "mongodb";

import { isStaleTestDatabase } from "./databases";

const endpoint = process.env.MONGO_TEST_ENDPOINT ?? "mongodb://127.0.0.1:27117";

/**
 * Fails early with a hint when no test database runs, and removes the databases
 * of older runs that were stopped before they could do it.
 */
export default async function globalSetup() {
  const client = new MongoClient(endpoint, { serverSelectionTimeoutMS: 3000 });
  try {
    await client.connect();
  } catch (cause) {
    throw new Error(
      `No MongoDB at ${endpoint}. Start one with "pnpm test:db", or set MONGO_TEST_ENDPOINT.`,
      { cause },
    );
  }
  const { databases } = await client.db().admin().listDatabases();
  for (const { name } of databases) {
    if (isStaleTestDatabase(name)) {
      await client.db(name).dropDatabase();
    }
  }
  await client.close();
}
