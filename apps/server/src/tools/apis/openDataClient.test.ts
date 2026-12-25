import { afterEach, beforeEach, expect, test, vi } from "vitest";

const HOUR_MS = 60 * 60 * 1000;

const fetch = vi.fn<(url: URL, init: RequestInit) => Promise<Response>>();
const data = (headers: Record<string, string> = {}) =>
  Response.json({ ok: true }, { headers });
const page = (status = 200) =>
  new Response("<!DOCTYPE html><title>Verifying your browser</title>", {
    status,
    headers: { "content-type": "text/html; charset=utf-8" },
  });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "Date"] });
  vi.stubGlobal("fetch", fetch);
  vi.spyOn(console, "error").mockImplementation(() => {});
  fetch.mockReset();
  fetch.mockImplementation(async () => data());
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.doUnmock("../logger");
});

/** The environment is read when the server starts. */
async function start(contact?: string) {
  vi.resetModules();
  vi.stubEnv("API_CONTACT", contact);
  const logger = {
    debug: vi.fn<(message: string) => void>(),
    warn: vi.fn<(message: string) => void>(),
  };
  vi.doMock("../logger", () => ({ logger }));
  const { OpenDataClient, RefusedError } = await import("./openDataClient");
  const client = new OpenDataClient("https://data.example", {
    intervalMs: 1000,
    maxAttempts: 3,
  });
  /** Gives the answer, or the error, without real waiting. */
  const ask = async () => {
    const result = client.get("/x").catch((e: unknown) => e);
    await vi.runAllTimersAsync();
    return result;
  };
  return { client, ask, RefusedError, logger };
}

const sentUserAgent = () =>
  new Headers(fetch.mock.lastCall![1].headers).get("user-agent");

test("sends the contact only when there is one", async () => {
  for (const contact of [undefined, "", "  "]) {
    const { ask } = await start(contact);
    await ask();
    expect(sentUserAgent()).toBe("your-spotify-dashboard/1.0");
  }
  const { ask } = await start("https://contact.example/me");
  await ask();
  expect(sentUserAgent()).toBe(
    "your-spotify-dashboard/1.0 ( https://contact.example/me )",
  );
});

test("does not send a contact that is not one line of ASCII", async () => {
  for (const contact of ["a@b.example\r\nX-Other: 1", "müller@b.example"]) {
    const { ask } = await start(contact);
    expect(await ask()).toEqual({ ok: true });
    expect(sentUserAgent()).toBe("your-spotify-dashboard/1.0");
  }
});

test("a page instead of data is a refusal, without another try for hours", async () => {
  const { ask, RefusedError, logger } = await start();
  fetch.mockImplementation(async () => page());
  expect(await ask()).toBeInstanceOf(RefusedError);
  expect(await ask()).toBeInstanceOf(RefusedError);
  vi.setSystemTime(Date.now() + 2 * HOUR_MS);
  expect(await ask()).toBeInstanceOf(RefusedError);
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(logger.warn).toHaveBeenCalledTimes(1);
  expect(logger.warn.mock.calls[0]![0]).toContain("API_CONTACT");

  fetch.mockImplementation(async () => data());
  vi.setSystemTime(Date.now() + 2 * HOUR_MS);
  expect(await ask()).toEqual({ ok: true });
});

test("does not ask for a contact that is already set", async () => {
  const { ask, logger } = await start("https://contact.example/me");
  fetch.mockImplementation(async () => page(403));
  await ask();
  expect(logger.warn).toHaveBeenCalledTimes(1);
  expect(logger.warn.mock.calls[0]![0]).not.toContain("API_CONTACT");
});

test("the page of a server error is a short outage", async () => {
  const { ask, RefusedError } = await start();
  fetch.mockImplementationOnce(async () => page(502));
  expect(await ask()).toEqual({ ok: true });
  fetch.mockImplementation(async () => page(502));
  expect(await ask()).not.toBeInstanceOf(RefusedError);
  expect(fetch).toHaveBeenCalledTimes(5);
});

test("keeps one second between requests, and waits when the limit is reached", async () => {
  const { client } = await start();
  const times: number[] = [];
  const begin = Date.now();
  const limits = [
    { "x-ratelimit-remaining": "1", "x-ratelimit-reset-in": "8" },
    { "x-ratelimit-remaining": "0", "x-ratelimit-reset-in": "7" },
    {},
  ];
  fetch.mockImplementation(async () => {
    times.push(Date.now() - begin);
    return data(limits[times.length - 1] as Record<string, string>);
  });
  const all = Promise.all([
    client.get("/1"),
    client.get("/2"),
    client.get("/3"),
  ]);
  await vi.runAllTimersAsync();
  await all;
  expect(times).toEqual([0, 1000, 8000]);
});
