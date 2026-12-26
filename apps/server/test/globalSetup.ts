import { MongoClient } from "mongodb";

const endpoint = process.env.MONGO_TEST_ENDPOINT ?? "mongodb://127.0.0.1:27117";

/** Fails early with a hint when no test database runs. */
export default async function globalSetup() {
  const client = new MongoClient(endpoint, { serverSelectionTimeoutMS: 3000 });
  try {
    await client.connect();
  } catch (cause) {
    throw new Error(
      `No MongoDB at ${endpoint}. Start one with "pnpm test:db", or set MONGO_TEST_ENDPOINT.`,
      { cause },
    );
  } finally {
    await client.close();
  }
}
