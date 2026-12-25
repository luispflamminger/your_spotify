import { Server } from "http";
import { AddressInfo } from "net";

import { sign } from "jsonwebtoken";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";

import { createTestUser } from "../../test/helpers";
import { app } from "../app";
import { storeInUser } from "../database";
import {
  AlbumModel,
  ArtistModel,
  InfosModel,
  PrivateDataModel,
  RecapModel,
  TrackModel,
  UserModel,
} from "../database/Models";
import { Recap, RecapPeriods } from "../features/recap";

const HOUR_MS = 3_600_000;
const ARTISTS = 8;
const SONGS = 40;

let server: Server;
let user: Awaited<ReturnType<typeof createTestUser>>["user"];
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
  await ArtistModel.create(
    Array.from({ length: ARTISTS }, (_, index) => ({
      id: `artist-${index}`,
      name: `Artist ${index}`,
    })),
  );
  await AlbumModel.create(
    Array.from({ length: ARTISTS }, (_, index) => ({
      id: `album-${index}`,
      name: `Album ${index}`,
      artists: [`artist-${index}`],
    })),
  );
  await TrackModel.create(
    Array.from({ length: SONGS }, (_, index) => ({
      id: `song-${index}`,
      name: `Song ${index}`,
      album: `album-${index % ARTISTS}`,
      artists: [`artist-${index % ARTISTS}`],
    })),
  );
});

const createPlay = (playedAt: Date, song: number, values: object = {}) => ({
  owner: user._id,
  id: `song-${song}`,
  albumId: `album-${song % ARTISTS}`,
  primaryArtistId: `artist-${song % ARTISTS}`,
  artistIds: [`artist-${song % ARTISTS}`],
  durationMs: 200_000,
  played_at: playedAt,
  ...values,
});

/** `count` plays, one every `hours` hours. The first songs come most often. */
const addPlays = (start: string, count: number, hours: number, values = {}) =>
  InfosModel.insertMany(
    Array.from({ length: count }, (_, index) =>
      createPlay(
        new Date(Date.parse(start) + index * hours * HOUR_MS),
        Math.floor((((index * 7) % SONGS) * ((index * 3) % SONGS)) / SONGS),
        values,
      ),
    ),
  );

const get = async <T>(path: string, headers: Record<string, string> = {}) => {
  const { port } = server.address() as AddressInfo;
  const response = await fetch(`http://127.0.0.1:${port}/recap${path}`, {
    headers: { cookie, ...headers },
  });
  return { status: response.status, body: (await response.json()) as T };
};

test("lists the years and months with enough plays", async () => {
  await addPlays("2022-01-10T10:00:00Z", 800, 10);
  await addPlays("2023-05-01T10:00:00Z", 25, 10);
  const { status, body } = await get<RecapPeriods>("/periods");
  expect(status).toBe(200);
  // 25 plays are enough for a month, but not for a year.
  expect(body.years.map((year) => year.period)).toEqual(["2022"]);
  expect(body.years[0]!.cover.tiles).toHaveLength(12);
  expect(body.months[0]).toMatchObject({ period: "2023-05", plays: 25 });
  expect(body.all).toMatchObject({ period: "all", plays: 825 });
});

test("tells the story of a year", async () => {
  await addPlays("2021-01-10T10:00:00Z", 600, 14);
  await addPlays("2022-01-10T10:00:00Z", 900, 9);
  const { status, body } = await get<Recap>("/2022");
  expect(status).toBe(200);
  expect(body).toMatchObject({ period: "2022", kind: "year", running: false });
  const kinds = body.slides.map((slide) => slide.kind);
  expect(kinds[0]).toBe("opening");
  expect(kinds.at(-1)).toBe("summary");
  expect(kinds).toEqual(
    expect.arrayContaining(["minutes", "topSongs", "race", "versus", "role"]),
  );
  // Not known for these plays, so not guessed.
  for (const kind of ["genres", "earAge", "travel", "skips"]) {
    expect(kinds).not.toContain(kind);
  }
  const minutes = body.slides.find((slide) => slide.kind === "minutes");
  expect(minutes).toMatchObject({ plays: 900, ms: 900 * 200_000 });
});

test("puts a play at midnight into the local year", async () => {
  // 23:30 in UTC is already 2022 in Berlin.
  await addPlays("2021-12-31T23:30:00Z", 40, 1);
  const { body } = await get<Recap>("/2022");
  expect(body.slides[0]).toMatchObject({
    kind: "opening",
    at: "2021-12-31T23:30:00.000Z",
  });
  expect((await get("/2021")).status).toBe(404);
});

test("a small year gets a short story", async () => {
  await addPlays("2016-02-01T10:00:00Z", 43, 100);
  const { status, body } = await get<Recap>("/2016");
  expect(status).toBe(200);
  expect(body.slides.length).toBeGreaterThanOrEqual(4);
  expect(body.slides.length).toBeLessThan(14);
});

test("makes a stored recap again only when something changed", async () => {
  await addPlays("2022-01-10T10:00:00Z", 100, 10);
  await get("/2022");
  await RecapModel.updateOne(
    { period: "2022" },
    { $set: { json: '{"slides":[]}' } },
  );
  expect((await get<Recap>("/2022")).body.slides).toEqual([]);

  await addPlays("2022-08-10T10:00:00Z", 1, 1);
  const changed = await get<Recap>("/2022");
  expect(changed.body.slides[1]).toMatchObject({ plays: 101 });

  await storeInUser("_id", user._id, {
    settings: { ...user.settings, timezone: "America/New_York" },
  });
  expect((await get<Recap>("/2022")).body.timezone).toBe("America/New_York");

  await UserModel.findByIdAndUpdate(user._id, {
    settings: { ...user.settings, metricUsed: "duration" },
  });
  expect((await get<Recap>("/2022")).body.metric).toBe("duration");
});

test("ignores hidden artists", async () => {
  await addPlays("2022-01-10T10:00:00Z", 60, 10);
  await addPlays("2022-03-10T10:00:00Z", 60, 10, { blacklistedBy: ["artist"] });
  const { body } = await get<Recap>("/2022");
  expect(body.slides[1]).toMatchObject({ kind: "minutes", plays: 60 });
});

test("does not tell guests where the user was", async () => {
  await addPlays("2022-01-10T10:00:00Z", 100, 10, { country: "DE" });
  await addPlays("2022-07-01T10:00:00Z", 30, 4, { country: "IT" });
  await UserModel.updateOne({ _id: user._id }, { publicToken: "public" });
  const kinds = (body: Recap) => body.slides.map((slide) => slide.kind);
  expect(kinds((await get<Recap>("/2022")).body)).toContain("travel");
  const guest = await get<Recap>("/2022?token=public", { cookie: "" });
  expect(guest.status).toBe(200);
  expect(kinds(guest.body)).not.toContain("travel");
});

test("answers wrong requests with an error", async () => {
  expect((await get("/2022")).status).toBe(404);
  expect((await get("/2022-13")).status).toBe(400);
  expect((await get("/today")).status).toBe(400);
  expect((await get("/periods", { cookie: "" })).status).toBe(401);
  expect((await get<RecapPeriods>("/periods")).body).toEqual({
    years: [],
    months: [],
  });
});
