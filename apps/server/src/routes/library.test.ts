import http from "http";
import { AddressInfo } from "net";

import { sign } from "jsonwebtoken";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";

import { createLibraryUser } from "../../test/library";
import { spotify } from "../../test/setup";
import { app } from "../app";
import { PrivateDataModel } from "../database/Models";
import { createPrivateData } from "../database/queries/privateData";

let server: http.Server;
let url: string;
let cookie: string;

beforeAll(async () => {
  server = http.createServer(app);
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/library`;
});

afterAll(() => new Promise((resolve) => server.close(resolve)));

beforeEach(async () => {
  await createPrivateData();
  const { jwtPrivateKey } = (await PrivateDataModel.findOne().lean())!;
  const { userId } = await createLibraryUser();
  cookie = `token=${sign({ userId }, jwtPrivateKey)}`;
});

async function call(method: string, path: string, body?: object) {
  const response = await fetch(url + path, {
    method,
    headers: { cookie, "Content-Type": "application/json" },
    body: body && JSON.stringify(body),
  });
  const text = await response.text();
  return {
    status: response.status,
    body: response.ok && text ? JSON.parse(text) : undefined,
  };
}

test("reads the library and accepts a suggestion", async () => {
  const artist = spotify.artist("Artist");
  spotify.saveAlbum(spotify.album("Album", [artist]));
  expect((await call("GET", "/status")).body).toMatchObject({ ready: false });
  expect((await call("POST", "/sync")).status).toBe(202);
  await vi.waitFor(async () =>
    expect((await call("GET", "/status")).body).toMatchObject({
      ready: true,
      syncing: false,
    }),
  );
  for (const page of ["/overview", "/playlists", "/albums"]) {
    expect((await call("GET", page)).status).toBe(200);
  }
  const { rules } = (await call("GET", "/care")).body;
  expect(rules[0]).toMatchObject({ id: "follow-album-artists", open: 1 });

  const rule = "/care/follow-album-artists";
  const { suggestions } = (await call("GET", rule)).body;
  const keys = suggestions.map(({ key }: { key: string }) => key);
  expect((await call("POST", `${rule}/dismiss`, { keys })).status).toBe(204);
  expect((await call("GET", rule)).body).toEqual({
    suggestions: [],
    hidden: 1,
  });
  expect((await call("POST", `${rule}/restore`)).status).toBe(204);
  const accepted = await call("POST", `${rule}/accept`, { keys });
  expect(accepted.body).toMatchObject({ changed: [{ name: "Artist" }] });
  expect(spotify.followed).toEqual([artist.id]);
});

test("changes and checks the settings of a rule", async () => {
  const rule = "/care/follow-liked-artists";
  const settings = { minLikedSongs: 3 };
  const updated = await call("PUT", rule, { mode: "auto", settings });
  expect(updated.body).toMatchObject({ mode: "auto", settings });
  const invalid = { settings: { minLikedSongs: 0 } };
  expect((await call("PUT", rule, invalid)).status).toBe(400);
  expect((await call("POST", `${rule}/preview`, invalid)).status).toBe(400);
  expect((await call("GET", "/care/unknown")).status).toBe(400);
  const manual = await call("PUT", "/care/remove-duplicates", { mode: "auto" });
  expect(manual.status).toBe(400);
});

test("needs a sign-in", async () => {
  cookie = "";
  expect((await call("GET", "/care")).status).toBe(401);
});
