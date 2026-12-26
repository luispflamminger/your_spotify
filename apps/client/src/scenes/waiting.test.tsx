import { act, render, screen } from "@testing-library/react";
import { ReactNode } from "react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { libraryApi, LibraryStatus } from "../services/apis/library";
import { playlistsApi } from "../services/apis/playlists";
import { radarApi } from "../services/apis/radar";
import store from "../services/redux";
import Library from "./Library/Library";
import { Inbox } from "./Playlists/Inbox/Inbox";
import { Learning } from "./Playlists/Learning/Learning";
import { Artists } from "./Radar/Artists";
import { Concerts } from "./Radar/Concerts";
import { Releases } from "./Radar/Releases";

// The pages of a new user, while the server still works.

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** Answers with one state after the other, and then with the last one. */
function answer<T extends object, K extends keyof T>(
  api: T,
  name: K,
  ...states: object[]
) {
  return vi
    .spyOn(api as any, name as any)
    .mockImplementation(async () => ({
      data: states.length > 1 ? states.shift() : states[0],
    }));
}

const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

async function open(page: ReactNode) {
  render(
    <Provider store={store}>
      <MemoryRouter>{page}</MemoryRouter>
    </Provider>,
  );
  await wait(0);
}

const release = {
  id: "1",
  title: "Paper Boats",
  type: "album",
  releaseDate: "2026-12-20",
  images: [],
  artists: [{ name: "Neon Foxes" }],
  reason: { artistId: "a", artist: "Neon Foxes", text: "followed" },
};

test("releases: who is watched, how far the check is, and the result", async () => {
  const progress = { done: 0, total: 0, running: false };
  const page = {
    releases: [],
    choosingArtists: false,
    progress: { ...progress, done: 12, total: 80, running: true },
    canSave: true,
    canAddToPlaylist: true,
  };
  answer(
    radarApi,
    "releases",
    { ...page, progress, choosingArtists: true },
    { ...page, progress: { ...page.progress, secondsLeft: 480 } },
    { ...page, releases: [release] },
  );
  await open(<Releases />);
  expect(
    screen.getByText("Finding out which artists matter to you"),
  ).toBeTruthy();
  await wait(10_000);
  expect(screen.getByText("Looking for new releases")).toBeTruthy();
  expect(screen.getByText("12 of 80 artists")).toBeTruthy();
  expect(screen.getByText("about 8 min left")).toBeTruthy();
  await wait(10_000);
  expect(screen.getAllByText(/Paper Boats/).length).toBeGreaterThan(0);
  // It is not done, and still says so.
  expect(screen.getByText("12 of 80 artists")).toBeTruthy();
});

test("releases and artists: little music is not a problem of the server", async () => {
  answer(radarApi, "artists", { artists: [], choosingArtists: false });
  await open(<Artists />);
  expect(screen.getByText("No artists to watch yet")).toBeTruthy();
});

test("concerts: who is watched, the search, and the result", async () => {
  const checkedAt = new Date().toISOString();
  const page = {
    place: { city: "Columbus" },
    concerts: [],
    suggestions: [],
    choosingArtists: false,
    source: { enabled: true, limitReached: false },
  };
  answer(radarApi, "concerts", { ...page, choosingArtists: true }, page, {
    ...page,
    source: { ...page.source, checkedAt },
  });
  await open(<Concerts />);
  expect(
    screen.getByText("Finding out which artists matter to you"),
  ).toBeTruthy();
  await wait(4000);
  expect(screen.getByText("Looking for concerts near Columbus")).toBeTruthy();
  await wait(4000);
  expect(screen.getByText("No concerts found near Columbus")).toBeTruthy();
});

test("concerts: asks for the key and the city, and does not wait", async () => {
  const page = {
    concerts: [],
    suggestions: [],
    choosingArtists: true,
    source: { enabled: false, limitReached: false },
  };
  const concerts = answer(radarApi, "concerts", page, {
    ...page,
    source: { ...page.source, enabled: true },
  });
  await open(<Concerts />);
  expect(screen.getByText("Concerts need a free key")).toBeTruthy();
  await wait(60_000);
  expect(concerts).toHaveBeenCalledTimes(1);
});

test("library: waits for the first sync and shows its steps", async () => {
  const status: Partial<LibraryStatus> = {
    needsReconnect: false,
    ready: false,
    syncing: false,
    complete: [],
    failed: [],
  };
  answer(libraryApi, "status", status, {
    ...status,
    syncing: true,
    complete: ["tracks", "albums", "artists"],
    reading: { list: "playlists", done: 30, total: 40, secondsLeft: 15 },
  });
  await open(<Library />);
  expect(screen.getByText("Your library is not here yet")).toBeTruthy();
  await wait(5000);
  expect(screen.getByText("Reading your library")).toBeTruthy();
  expect(screen.getByText("4 of 4: Playlists")).toBeTruthy();
  expect(screen.getByText("30 of 40, less than a minute left")).toBeTruthy();
});

const settings = { suggestFrom: 0.5, addFrom: 0.8 };

test("inbox: loads the songs when the playlists are learned", async () => {
  const counts = { new: 0, matched: 0, unmatched: 0 };
  const inbox = answer(playlistsApi, "inbox", { items: [], counts });
  answer(
    playlistsApi,
    "sorting",
    { settings, updating: true, learnable: 12, playlists: [] },
    { settings, updating: false, learnable: 12, playlists: [{ id: "p" }] },
  );
  await open(<Inbox />);
  expect(screen.getByText("Learning your playlists")).toBeTruthy();
  expect(screen.getByText("12 playlists")).toBeTruthy();
  expect(inbox).toHaveBeenCalledTimes(1);
  await wait(2000);
  expect(inbox).toHaveBeenCalledTimes(2);
  expect(screen.getByText("The inbox is empty")).toBeTruthy();
});

test("learning: does not offer to learn playlists that do not exist", async () => {
  answer(playlistsApi, "sorting", {
    settings,
    updating: false,
    learnable: 0,
    playlists: [],
  });
  await open(<Learning />);
  expect(
    screen.getByText("You have no playlists of your own yet"),
  ).toBeTruthy();
  expect(screen.queryByRole("button")).toBeNull();
});
