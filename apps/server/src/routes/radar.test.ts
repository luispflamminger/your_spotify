import http from "http";
import { AddressInfo } from "net";

import { sign } from "jsonwebtoken";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";

import { createLibraryUser } from "../../test/library";
import { concert, createSource, watch } from "../../test/radar";
import { app } from "../app";
import { PrivateDataModel, RadarMarkModel } from "../database/Models";
import { createPrivateData } from "../database/queries/privateData";
import { readConcertSources } from "../features/radar/concertSync";
import { addDays, toDay } from "../features/radar/time";
import { deleteUser } from "../tools/user";

let server: http.Server;
let origin: string;
let cookie: string;
let userId: string;
let artistId: string;

const soon = addDays(toDay(new Date()), 20);

beforeAll(async () => {
  server = http.createServer(app);
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => new Promise((resolve) => server.close(resolve)));

beforeEach(async () => {
  await createPrivateData();
  const { jwtPrivateKey } = (await PrivateDataModel.findOne().lean())!;
  ({ userId } = await createLibraryUser());
  cookie = `token=${sign({ userId }, jwtPrivateKey)}`;
  artistId = await watch(userId, "Neon Foxes");
  await readConcertSources([createSource(() => [concert("Neon Foxes", soon)])]);
});

async function call(method: string, path: string, body?: object) {
  const response = await fetch(`${origin}/radar${path}`, {
    method,
    headers: { cookie, "Content-Type": "application/json" },
    body: body && JSON.stringify(body),
  });
  const text = await response.text();
  const isJson = response.headers.get("content-type")?.includes("json");
  return {
    status: response.status,
    body: isJson && text ? JSON.parse(text) : text,
  };
}

test("shows concerts and stores a mark", async () => {
  const { body } = await call("GET", "/concerts");
  expect(body).toMatchObject({
    place: { city: "Berlin" },
    concerts: [{ title: "Neon Foxes", day: soon }],
    suggestions: [],
  });
  const [{ id }] = body.concerts;
  expect((await call("PUT", `/events/${id}`, { mark: "going" })).status).toBe(
    204,
  );
  expect((await call("GET", "/teaser")).body.concerts).toMatchObject([
    { id, mark: "going" },
  ]);
  expect((await call("PUT", `/events/${id}`, { mark: "maybe" })).status).toBe(
    400,
  );
  const calendar = await call("GET", `/events/${id}/calendar`);
  expect(calendar.body).toContain("SUMMARY:Neon Foxes");
  expect((await call("GET", `/artist/${artistId}`)).body).toMatchObject({
    concerts: [{ id }],
    releases: [],
  });

  await call("PUT", `/events/${id}`, { mark: "hidden" });
  expect((await call("GET", "/teaser")).body.concerts).toEqual([]);
  await call("PUT", `/events/${id}`, { mark: null });
  expect(await RadarMarkModel.countDocuments()).toBe(0);
});

test("a muted artist has no concerts", async () => {
  await call("PUT", `/artists/${artistId}`, { choice: "muted" });
  expect((await call("GET", "/concerts")).body.concerts).toEqual([]);
  expect((await call("GET", "/artists")).body.artists).toMatchObject([
    { id: artistId, choice: "muted" },
  ]);
});

test("the calendar works without a cookie, but only with the address", async () => {
  const { calendarUrl } = (await call("GET", "/settings")).body;
  const read = (url: string) =>
    fetch(origin + new URL(url).pathname.replace(/^\/api/, ""));
  const answer = await read(calendarUrl);
  expect(answer.status).toBe(200);
  expect(answer.headers.get("content-type")).toContain("text/calendar");
  const wrong = calendarUrl.replace(/(.)\.ics/, (_: string, last: string) =>
    last === "a" ? "b.ics" : "a.ics",
  );
  expect((await read(wrong)).status).toBe(404);
  const renewed = (await call("POST", "/calendar/renew")).body;
  expect((await read(calendarUrl)).status).toBe(404);
  expect((await read(renewed.calendarUrl)).status).toBe(200);
});

test("changes only the settings that are sent", async () => {
  await call("PUT", "/settings", { radiusKm: 80 });
  const { body } = await call("PUT", "/settings", { remindDayBefore: false });
  expect(body.settings).toMatchObject({
    radiusKm: 80,
    remindDayBefore: false,
    remindTwoWeeksBefore: true,
  });
  for (const wrong of [
    { radiusKm: 0 },
    { webhookUrl: "file:///etc/passwd" },
    { place: { city: "X", latitude: 1, longitude: 1, timeZone: "Mars" } },
  ]) {
    expect((await call("PUT", "/settings", wrong)).status).toBe(400);
  }
});

test("needs a user", async () => {
  cookie = "";
  for (const path of ["/concerts", "/releases", "/settings", "/artists"]) {
    expect((await call("GET", path)).status).toBe(401);
  }
});

test("deleting a user deletes the marks and the calendar", async () => {
  const { concerts } = (await call("GET", "/concerts")).body;
  await call("PUT", `/events/${concerts[0].id}`, { mark: "going" });
  await deleteUser(userId);
  expect(await RadarMarkModel.countDocuments()).toBe(0);
});
