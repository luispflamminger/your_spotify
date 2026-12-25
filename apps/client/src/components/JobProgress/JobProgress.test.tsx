import { act, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { GenresState, JobProgress, useGenresProgress } from ".";
import { genresApi, GenresProgress } from "../../services/apis/genres";
import { EmptyState } from "../../ui";

const NOW = new Date("2026-12-25T12:00:00Z");
const progress = (changes: Partial<GenresProgress> = {}): GenresProgress => ({
  done: 120,
  total: 640,
  running: true,
  secondsLeft: 1260,
  withGenres: 100,
  ...changes,
});

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

test.each<[string, Partial<GenresProgress>]>([
  ["about 20 minutes left", {}],
  ["less than a minute left", { secondsLeft: 20 }],
  [
    "goes on in 12 minutes",
    { running: false, nextRunAt: "2026-12-25T12:12:00Z" },
  ],
  [
    "starts in a moment",
    { done: 0, running: false, nextRunAt: NOW.toISOString() },
  ],
])("says %s", (text, changes) => {
  render(<JobProgress progress={progress(changes)} unit="artists" />);
  expect(screen.getByText(text)).toBeTruthy();
});

test("shows the share that is done, and nothing at the end", () => {
  const { rerender } = render(
    <JobProgress progress={progress()} unit="artists" />,
  );
  expect(
    screen
      .getByRole("progressbar", { name: "120 of 640 artists" })
      .getAttribute("value"),
  ).toBe("0.1875");
  rerender(<JobProgress progress={progress({ done: 640 })} unit="artists" />);
  expect(screen.queryByRole("progressbar")).toBeNull();
});

function Page({ reload }: { reload: () => void }) {
  return (
    <MemoryRouter>
      <GenresState progress={useGenresProgress(reload)}>
        {({ withGenres, total }) => (
          <EmptyState title={`Genres of ${withGenres} of ${total}`} />
        )}
      </GenresState>
    </MemoryRouter>
  );
}

test("a page without genres follows the server, and loads again with news", async () => {
  const answers = [
    progress({ done: 0, withGenres: 0 }),
    progress({ done: 25, withGenres: 0 }),
    progress({ done: 25, withGenres: 20 }),
    progress({ done: 640, withGenres: 600, running: false }),
  ];
  const load = vi
    .spyOn(genresApi, "progress")
    .mockImplementation(async () => ({ data: answers.shift()! }) as any);
  const reload = vi.fn();
  render(<Page reload={reload} />);
  const next = () => act(() => vi.advanceTimersByTimeAsync(5000));

  await act(() => vi.advanceTimersByTimeAsync(0));
  expect(screen.getByText("0 of 640 artists looked up")).toBeTruthy();
  await next();
  expect(screen.getByText("25 of 640 artists looked up")).toBeTruthy();
  expect(reload).not.toHaveBeenCalled();
  await next();
  expect(reload).toHaveBeenCalledTimes(1);
  await next();
  expect(reload).toHaveBeenCalledTimes(2);
  expect(screen.getByText("Genres of 600 of 640")).toBeTruthy();

  // All is done, so it stops asking.
  await next();
  expect(load).toHaveBeenCalledTimes(4);
});

test("says that genres need music, when there is none", async () => {
  vi.spyOn(genresApi, "progress").mockResolvedValue({
    data: progress({ done: 0, total: 0, withGenres: 0, running: false }),
  } as any);
  render(<Page reload={vi.fn()} />);
  await act(() => vi.advanceTimersByTimeAsync(0));
  expect(screen.getByText("Nothing played yet")).toBeTruthy();
});
