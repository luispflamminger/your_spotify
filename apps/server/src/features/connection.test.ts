import http from "http";
import { AddressInfo } from "net";

import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";

import { createTestUser } from "../../test/helpers";
import { createLibraryUser } from "../../test/library";
import { spotify } from "../../test/setup";
import { storeInUser } from "../database";
import { ActivityModel, InfosModel, UserModel } from "../database/Models";
import { recordNewPlays } from "../spotify/looper";
import { NetworkError } from "../tools/apis/queueHttpClient";
import { SpotifyAPI } from "../tools/apis/spotifyApi";
import { retryImportRequest } from "../tools/importers/retry";
import {
  describeConnection,
  getAccessToken,
  SpotifyConnectionError,
  storeSignIn,
} from "../tools/oauth/connection";
import { InvalidGrantError, spotifyProvider } from "../tools/oauth/Provider";
import { checkConnections } from "./connection";
import { changeLibrary } from "./library";
import { getLibraryStatus } from "./library/status";
import { radarSettings } from "./radar/settings";

const messages: { title: string; body: string }[] = [];
const phone = http.createServer(async (req, res) => {
  let body = "";
  for await (const part of req) {
    body += part;
  }
  messages.push({ title: String(req.headers.title), body });
  res.end();
});

beforeAll(async () => {
  await new Promise<void>((resolve) => {
    phone.listen(0, "127.0.0.1", resolve);
  });
});
afterAll(() => new Promise((resolve) => phone.close(resolve)));
beforeEach(() => {
  messages.length = 0;
});

const loadUser = (userId: string) => UserModel.findById(userId).lean();

async function createUserWithExpiredToken(name?: string) {
  const { user, userId } = await createTestUser(name);
  await storeInUser("_id", user._id, { expiresIn: 0 });
  return userId;
}

const revoke = () => {
  spotify.refreshError = { status: 400, error: "invalid_grant" };
};

test("stores the new refresh token if Spotify replaces it", async () => {
  const userId = await createUserWithExpiredToken();
  spotify.refreshToken = "second-token";
  await new SpotifyAPI(userId).me();
  expect(await loadUser(userId)).toMatchObject({
    accessToken: "fake-access-token",
    refreshToken: "second-token",
  });

  await storeInUser("_id", (await loadUser(userId))!._id, { expiresIn: 0 });
  spotify.refreshToken = undefined;
  await new SpotifyAPI(userId).me();
  expect((await loadUser(userId))!.refreshToken).toBe("second-token");
});

test("discards a token that Spotify has ended, and never sends it again", async () => {
  const userId = await createUserWithExpiredToken();
  revoke();
  const api = new SpotifyAPI(userId);
  const results = await Promise.allSettled([api.me(), api.me()]);
  for (const result of results) {
    expect(result).toMatchObject({
      status: "rejected",
      reason: { code: "SPOTIFY_CONNECTION_LOST" },
    });
  }
  await expect(api.me()).rejects.toThrow(SpotifyConnectionError);

  expect(spotify.tokenRequests).toEqual(["refresh_token"]);
  expect(spotify.calls).toEqual([]);
  expect(await loadUser(userId)).toMatchObject({
    accessToken: null,
    refreshToken: null,
    connectionLostAt: expect.any(Date),
  });
  expect(await getLibraryStatus(userId)).toMatchObject({
    needsReconnect: true,
  });
});

test.each([
  { status: 400, error: "invalid_client" },
  { status: 503, error: "server_error" },
])("keeps the token after another error: $error", async (error) => {
  const userId = await createUserWithExpiredToken();
  spotify.refreshError = error;
  await expect(new SpotifyAPI(userId).me()).rejects.toThrow("HTTP error");
  expect((await loadUser(userId))!.refreshToken).toBe("fake-refresh-token");
});

test("a sign-in during a failed refresh wins", async () => {
  const userId = await createUserWithExpiredToken();
  const { _id } = (await loadUser(userId))!;
  const refresh = vi
    .spyOn(spotifyProvider, "refresh")
    .mockImplementationOnce(async () => {
      await storeSignIn(_id, {
        accessToken: "new-access",
        refreshToken: "new-refresh",
        expiresIn: Date.now() + 3_600_000,
      });
      throw new InvalidGrantError();
    });
  expect(await getAccessToken(userId)).toBe("new-access");
  refresh.mockRestore();
  expect(await loadUser(userId)).toMatchObject({ refreshToken: "new-refresh" });
});

test("records the plays of the others when one connection has ended", async () => {
  const lost = await createUserWithExpiredToken("lost");
  const { userId } = await createTestUser("connected");
  const album = spotify.album("Album", [spotify.artist("Artist")]);
  spotify.recentlyPlayed = [
    {
      played_at: new Date().toISOString(),
      id: spotify.track("Song", album).id,
    },
  ];
  revoke();
  // Without a retry, which would wait for minutes.
  await recordNewPlays();
  expect(await InfosModel.distinct("owner")).toEqual([
    (await loadUser(userId))!._id,
  ]);

  await recordNewPlays();
  expect(spotify.tokenRequests).toHaveLength(1);
  expect((await loadUser(lost))!.refreshToken).toBeNull();
});

test("an import stops at once, but survives an outage", async () => {
  const lost = vi.fn(async () => {
    throw new SpotifyConnectionError();
  });
  await expect(retryImportRequest(lost)).rejects.toThrow(
    SpotifyConnectionError,
  );
  expect(lost).toHaveBeenCalledTimes(1);

  vi.useFakeTimers();
  const outage = vi
    .fn(async () => "song")
    .mockRejectedValueOnce(new NetworkError(new URL("http://a"), "down"));
  const result = retryImportRequest(outage);
  await vi.advanceTimersByTimeAsync(60_000);
  vi.useRealTimers();
  expect(await result).toBe("song");
});

test("a change of the library says that the connection has ended", async () => {
  const { user, userId } = await createLibraryUser();
  await storeInUser("_id", user._id, { expiresIn: 0 });
  revoke();
  const album = spotify.album("Album", [spotify.artist("Artist")]);
  const entry = { kind: "album" as const, id: album.id, name: album.name };
  const result = await changeLibrary(
    userId,
    { add: [entry] },
    { event: "saved", title: () => "Saved", link: "/library" },
  );
  expect(result).toMatchObject({ changed: [], error: "connection" });
});

test.each([
  ["2026-07-10T08:00:00Z", "2027-01-10T08:00:00.000Z"],
  // February has no 31st.
  ["2026-08-31T08:00:00Z", "2027-02-28T08:00:00.000Z"],
])("a sign-in on %s lasts until %s", (signIn, end) => {
  const { expiresAt } = describeConnection({
    refreshToken: "token",
    authorizedAt: new Date(signIn),
  });
  expect(expiresAt!.toISOString()).toBe(end);
});

test.each([
  ["2027-01-15T07:00:00Z", "ok"],
  ["2027-01-15T09:00:00Z", "expiring"],
  // Spotify decides, so the app does not call it lost before.
  ["2027-02-01T09:00:00Z", "expiring"],
])("on %s the state is %s", (now, state) => {
  const user = {
    refreshToken: "token",
    authorizedAt: new Date("2026-07-29T08:00:00Z"),
  };
  expect(describeConnection(user, new Date(now)).state).toBe(state);
});

const setWebhook = (userId: string) =>
  radarSettings.update(userId, {
    webhookUrl: `http://127.0.0.1:${(phone.address() as AddressInfo).port}/`,
  });

test("tells once two weeks before the end, and once after it", async () => {
  const { user, userId } = await createTestUser();
  await setWebhook(userId);
  await storeInUser("_id", user._id, {
    authorizedAt: new Date("2026-07-10T08:00:00Z"),
  });
  await checkConnections(new Date("2026-12-20T08:00:00Z"));
  expect(messages).toEqual([]);

  await checkConnections(new Date("2026-12-28T08:00:00Z"));
  await checkConnections(new Date("2027-01-02T08:00:00Z"));
  expect(messages.map(({ title }) => title)).toEqual([
    "Your Spotify connection ends on 10 January",
  ]);

  await storeInUser("_id", user._id, { expiresIn: 0 });
  revoke();
  await expect(getAccessToken(userId)).rejects.toThrow(SpotifyConnectionError);
  await checkConnections();
  await checkConnections();
  expect(messages.map(({ title }) => title)).toEqual([
    "Your Spotify connection ends on 10 January",
    "The connection to Spotify has ended",
  ]);
  expect(await ActivityModel.distinct("kind")).toEqual([
    "connection.expiring",
    "connection.lost",
  ]);

  // The next connection gets its own messages.
  await storeSignIn(user._id, { refreshToken: "token" });
  await checkConnections();
  expect(messages).toHaveLength(2);
  expect((await loadUser(userId))!.connectionLostAt).toBeUndefined();
});

test("does not claim to know the sign-in of old users", async () => {
  const { user, userId } = await createTestUser();
  const firstSeen = new Date("2026-12-25T08:00:00Z");
  await checkConnections(firstSeen);
  await checkConnections(new Date("2026-12-26T08:00:00Z"));
  const old = (await loadUser(userId))!;
  expect(old.authorizedAt).toBeUndefined();
  expect(describeConnection(old, firstSeen)).toEqual({
    state: "ok",
    expiresAt: new Date("2027-06-25T08:00:00Z"),
    latest: true,
  });

  await setWebhook(userId);
  await checkConnections(new Date("2027-06-20T08:00:00Z"));
  expect(messages).toMatchObject([
    {
      title: "Your Spotify connection ends by 25 June",
      body: expect.stringContaining("does not know your last sign-in"),
    },
  ]);

  await storeSignIn(user._id, {});
  expect(describeConnection((await loadUser(userId))!)).toMatchObject({
    state: "ok",
    latest: false,
  });
});

test("sends no messages about accounts that never had a connection", async () => {
  const { user } = await createTestUser();
  await storeInUser("_id", user._id, { accessToken: "", refreshToken: "" });
  await checkConnections();
  expect(await ActivityModel.countDocuments()).toBe(0);
});
