import { Server } from "http";
import { AddressInfo } from "net";

import { sign } from "jsonwebtoken";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";

import { exportEntry } from "../../test/exportEntries";
import { createTestUser } from "../../test/helpers";
import { spotify } from "../../test/setup";
import { app } from "../app";
import { storeInUser } from "../database";
import {
  GlobalPreferencesModel,
  ImporterStateModel,
  PrivateDataModel,
  UserModel,
} from "../database/Models";
import { User } from "../database/schemas/user";

let server: Server;
let user: User;
let cookie: string;

beforeAll(async () => {
  server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
});

afterAll(() => new Promise((resolve) => server.close(resolve)));

beforeEach(async () => {
  ({ user } = await createTestUser());
  await PrivateDataModel.create({ jwtPrivateKey: "secret" });
  cookie = `token=${sign({ userId: user._id.toString() }, "secret")}`;
});

const call = (path: string, init: RequestInit = {}) =>
  fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}${path}`, {
    redirect: "manual",
    ...init,
    headers: { cookie, ...init.headers },
  });

const loseConnection = () =>
  storeInUser("_id", user._id, {
    accessToken: null,
    refreshToken: null,
    connectionLostAt: new Date("2026-12-01T00:00:00Z"),
  });

const getMe = async (path = "/me") => (await call(path)).json();

test("a sign-in starts a new connection", async () => {
  await GlobalPreferencesModel.create({});
  await loseConnection();
  expect((await getMe()).connection).toEqual({
    state: "lost",
    latest: false,
    lostAt: "2026-12-01T00:00:00.000Z",
  });

  spotify.me = { id: user.spotifyId!, display_name: "tester" };
  const redirect = await call("/oauth/spotify");
  const state = new URL(redirect.headers.get("location")!).searchParams.get(
    "state",
  );
  const oauthCookie = redirect.headers.get("set-cookie")!.split(";")[0]!;
  const before = Date.now();
  await call(`/oauth/spotify/callback?code=code&state=${state}`, {
    headers: { cookie: oauthCookie },
  });

  const stored = (await UserModel.findById(user._id).lean())!;
  expect(stored.refreshToken).toBe("fake-refresh-token");
  expect(stored.authorizedAt!.getTime()).toBeGreaterThanOrEqual(before);
  expect(stored.connectionLostAt).toBeUndefined();
  expect((await getMe()).connection).toMatchObject({
    state: "ok",
    expiresAt: expect.any(String),
    latest: false,
  });
});

test("guests do not hear about the connection", async () => {
  await loseConnection();
  await storeInUser("_id", user._id, { publicToken: "public" });
  const me = await getMe("/me?token=public");
  expect(me.status).toBe(true);
  expect(me).not.toHaveProperty("connection");
});

const upload = (type: string, entries: object[]) => {
  const body = new FormData();
  body.append("imports", new Blob([JSON.stringify(entries)]), "history.json");
  return call(`/import/${type}`, { method: "POST", body });
};

test("without a connection, only the import that needs it stops", async () => {
  await loseConnection();
  const search = await upload("privacy", [
    {
      endTime: "2024-01-01 10:00",
      artistName: "Artist",
      trackName: "Song",
      msPlayed: 60_000,
    },
  ]);
  expect(search.status).toBe(409);
  expect(await search.json()).toMatchObject({
    code: "SPOTIFY_CONNECTION_LOST",
  });

  const failed = await ImporterStateModel.create({
    user: user._id,
    type: "privacy",
    status: "failure",
    current: 1,
    total: 2,
    metadata: ["missing.json"],
  } as never);
  const retry = await call("/import/retry", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ existingStateId: String(failed._id) }),
  });
  expect(retry.status).toBe(409);
  // The user can try again after the sign-in.
  expect(await ImporterStateModel.findById(failed._id).lean()).toMatchObject({
    status: "failure",
  });

  const files = await upload("full-privacy", [
    exportEntry("Song", "Artist", "2024-01-01T10:00:00Z"),
  ]);
  expect(await files.json()).toEqual({ code: "IMPORT_STARTED" });
});

test("a request to Spotify says that the user must sign in", async () => {
  await loseConnection();
  for (const path of ["/oauth/spotify/me", "/spotify/playlists"]) {
    const response = await call(path);
    expect(response.status).toBe(409);
    expect((await response.json()).code).toBe("SPOTIFY_CONNECTION_LOST");
  }
});
