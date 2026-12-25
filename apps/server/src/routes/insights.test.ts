import { AddressInfo } from "net";

import { sign } from "jsonwebtoken";
import { afterAll, beforeAll, expect, test } from "vitest";

import { createTestUser } from "../../test/helpers";
import { app } from "../app";
import { ArtistGenresModel, InfosModel, TrackModel } from "../database/Models";
import {
  createPrivateData,
  getPrivateData,
} from "../database/queries/privateData";
import { refreshAll } from "../features/insights/reports";

let server: ReturnType<typeof app.listen>;

beforeAll(async () => {
  server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
});

afterAll(() => {
  server.close();
});

/** Signs a new user in and returns how to send requests as this user. */
async function signIn() {
  const { user, userId } = await createTestUser();
  await createPrivateData();
  const secrets = await getPrivateData();
  const cookie = `token=${sign({ userId }, secrets!.jwtPrivateKey)}`;
  const get = async (path: string) => {
    const { port } = server.address() as AddressInfo;
    const response = await fetch(`http://127.0.0.1:${port}/insights${path}`, {
      headers: { cookie },
    });
    return {
      status: response.status,
      body: response.ok ? await response.json() : undefined,
    };
  };
  return { user, get };
}

test("needs a signed-in user", async () => {
  const { port } = server.address() as AddressInfo;
  const response = await fetch(`http://127.0.0.1:${port}/insights/life`);
  expect(response.status).toBe(401);
});

test("checks the parameters", async () => {
  const { get } = await signIn();
  expect((await get("/unknown")).status).toBe(400);
  expect((await get("/day/2024-13-01")).status).toBe(400);
  expect((await get("/on-this-day?date=today")).status).toBe(400);
});

test("answers without plays", async () => {
  const { get } = await signIn();
  expect((await get("/life")).body).toEqual({
    updating: false,
    artists: {},
    songs: {},
  });
  expect((await get("/on-this-day")).body.years).toEqual([]);
});

test("gives reports, days and genres", async () => {
  const { user, get } = await signIn();
  const base = { owner: user._id, albumId: "x", durationMs: 60_000 };
  await InfosModel.create([
    {
      ...base,
      id: "t1",
      primaryArtistId: "main",
      artistIds: ["main"],
      played_at: new Date("2024-05-02T10:00:00Z"),
    },
    {
      ...base,
      id: "t2",
      primaryArtistId: "side",
      artistIds: ["side"],
      played_at: new Date("2024-08-02T10:00:00Z"),
    },
  ]);
  await TrackModel.create({
    id: "t1",
    name: "Song",
    album: "x",
    artists: ["main"],
  });
  const dates = {
    tags: {},
    misses: 0,
    checkedAt: new Date(),
    nextCheckAt: new Date(),
  };
  const genre = (name: string, weight: number) => ({
    genre: name,
    weight,
    source: "musicbrainz" as const,
    confidence: 1,
  });
  await ArtistGenresModel.create([
    { ...dates, artistId: "main", name: "Main", genres: [genre("jazz", 1)] },
    {
      ...dates,
      artistId: "side",
      name: "Side",
      genres: [genre("pop", 0.75), genre("jazz", 0.25)],
    },
  ]);
  await refreshAll();

  for (const name of ["life", "rhythm", "places", "discovery", "records"]) {
    const { status, body } = await get(`/${name}`);
    expect(status).toBe(200);
    expect(body).toMatchObject({ updating: false, report: {} });
  }
  const day = await get("/day/2024-05-02");
  expect(day.body.plays).toEqual([
    { songId: "t1", minute: 12 * 60, ms: 60_000 },
  ]);
  const jazz = await get("/genre/jazz");
  expect(jazz.body).toMatchObject({
    topArtists: [
      { artistId: "main", ms: 60_000 },
      { artistId: "side", ms: 15_000 },
    ],
    songIds: ["t1"],
    quarters: [
      { quarter: "2024-04", ms: 60_000 },
      { quarter: "2024-07", ms: 15_000 },
    ],
  });
});
