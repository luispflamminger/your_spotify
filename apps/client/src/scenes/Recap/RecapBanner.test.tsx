import { act, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, test, vi } from "vitest";

import { recapApi, RecapPeriod } from "../../services/apis/recap";
import { RecapBanner } from "./RecapBanner";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const year = (period: string, artist: string, running = false) =>
  ({
    period,
    running,
    plays: 900,
    ms: 1,
    topArtist: { id: artist, name: artist, images: [] },
    topArtistPlays: 40,
    cover: { tiles: [], artists: [] },
  }) satisfies RecapPeriod;

async function renderOn(date: string, years: RecapPeriod[]) {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${date}T12:00:00`) });
  vi.spyOn(recapApi, "periods").mockResolvedValue({
    data: { years, months: [] },
  } as never);
  // Waits for the answer too.
  await act(async () => {
    render(<RecapBanner />, { wrapper: MemoryRouter });
  });
}

const RUNNING = [year("2026", "New Star", true), year("2025", "Old Star")];
const FINISHED = [year("2027", "First", true), year("2026", "New Star")];

test.each([
  ["2026-12-01", "30 days are left."],
  ["2026-12-30", "One day is left."],
  ["2026-12-31", "Today is its last day."],
])("on %s it shows the year so far", async (date, daysLeft) => {
  await renderOn(date, RUNNING);
  expect(screen.getByRole("heading").textContent).toBe("2026");
  expect(
    screen.getByText(`The year that sounds like New Star, so far. ${daysLeft}`),
  ).toBeTruthy();
  expect(
    screen.getAllByRole("link").map((link) => link.getAttribute("href")),
  ).toEqual(["/recap/2026"]);
  expect(screen.queryByText(/ready/)).toBeNull();
});

test("in January it shows the finished year", async () => {
  await renderOn("2027-01-05", FINISHED);
  expect(screen.getByRole("heading").textContent).toBe("2026");
  expect(screen.getByText(/New Star.*Your recap is ready/)).toBeTruthy();
});

test("does not name a year after an artist with a single play", async () => {
  const light = { ...year("2026", "By Chance", true), topArtistPlays: 1 };
  await renderOn("2026-12-30", [light]);
  expect(screen.getByText("One day is left.")).toBeTruthy();
});

test.each([
  ["in another month", "2026-11-30", RUNNING],
  ["in December without music in this year", "2026-12-10", RUNNING.slice(1)],
  [
    "in January without music in the last year",
    "2027-01-10",
    [year("2025", "Old")],
  ],
])("shows nothing %s", async (_, date, years) => {
  await renderOn(date, years);
  expect(screen.queryByRole("heading")).toBeNull();
});
