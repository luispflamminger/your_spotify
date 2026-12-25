import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach } from "vitest";

import { testDatabaseName } from "./databases";
import { FakeSpotify } from "./fakeSpotify";

// env.ts reads the environment when it is loaded, so all values must be set
// before the first import of server code. Test files are loaded after this
// file.
// The port is below 32768, where Linux starts to take ports for outgoing
// connections. One of those would sometimes have the port already.
const fakePort = 10_000 + Math.floor(Math.random() * 22_000);
const mongo = process.env.MONGO_TEST_ENDPOINT ?? "mongodb://127.0.0.1:27117";

Object.assign(process.env, {
  NODE_ENV: "development",
  CLIENT_ENDPOINT: "http://127.0.0.1:3000",
  API_ENDPOINT: "http://127.0.0.1:8080",
  SPOTIFY_PUBLIC: "test-client",
  SPOTIFY_SECRET: "test-secret",
  SPOTIFY_API_URL: `http://127.0.0.1:${fakePort}/v1`,
  SPOTIFY_ACCOUNTS_URL: `http://127.0.0.1:${fakePort}`,
  MONGO_ENDPOINT: `${mongo}/${testDatabaseName()}`,
  LOG_LEVEL: process.env.LOG_LEVEL ?? "error",
  TIMEZONE: "Europe/Berlin",
});

/** The fake Spotify server of this test file. It is emptied before each test. */
export const spotify = new FakeSpotify();

beforeAll(async () => {
  await spotify.listen(fakePort);
  await mongoose.connect(process.env.MONGO_ENDPOINT!);
  // Mongoose makes the indexes in the background. One that is made after the
  // end of the tests would bring the dropped database back.
  await Promise.all(
    Object.values(mongoose.models).map((model) => model.init()),
  );
});

beforeEach(async () => {
  spotify.reset();
  const collections = await mongoose.connection.db!.collections();
  await Promise.all(collections.map((collection) => collection.deleteMany({})));
});

afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
  await spotify.close();
});
