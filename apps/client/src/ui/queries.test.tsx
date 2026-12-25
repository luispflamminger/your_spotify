import { act, renderHook, waitFor } from "@testing-library/react";
import { expect, test } from "vitest";

import { usePages } from "./usePages";
import { useQuery } from "./useQuery";

/** Requests that are answered by hand, in any order. */
function createServer<T>() {
  const answers = new Map<string, (data: T) => void>();
  return {
    load: (key: string) =>
      new Promise<{ data: T }>((resolve) => {
        answers.set(key, (data) => resolve({ data }));
      }),
    answer: (key: string, data: T) => act(async () => answers.get(key)?.(data)),
  };
}

test("useQuery ignores an answer that arrives after a newer request", async () => {
  const server = createServer<string>();
  const { result, rerender } = renderHook(
    ({ id }) => useQuery(id, () => server.load(id)),
    { initialProps: { id: "slow" } },
  );
  rerender({ id: "fast" });

  await server.answer("fast", "new");
  await server.answer("slow", "old");

  expect(result.current).toMatchObject({ data: "new", loading: false });
});

test("useQuery keeps the old data while it loads, and after an error", async () => {
  const { result, rerender } = renderHook(
    ({ id }) =>
      useQuery(id, () =>
        id === "good"
          ? Promise.resolve({ data: "songs" })
          : Promise.reject(new Error("offline")),
      ),
    { initialProps: { id: "good" } },
  );
  await waitFor(() => expect(result.current.data).toBe("songs"));

  rerender({ id: "bad" });
  expect(result.current).toMatchObject({ data: "songs", loading: true });
  await waitFor(() => expect(result.current.error?.message).toBe("offline"));
  expect(result.current.data).toBe("songs");
});

test("usePages adds pages until the last one, and starts again for a new key", async () => {
  const { result, rerender } = renderHook(
    ({ kind }) =>
      usePages(
        kind,
        (pages) => Promise.resolve({ data: `${kind} ${pages.length + 1}` }),
        (page: string) => page.endsWith("2"),
      ),
    { initialProps: { kind: "songs" } },
  );
  await waitFor(() => expect(result.current.pages).toEqual(["songs 1"]));
  expect(result.current.done).toBe(false);

  await act(() => result.current.loadMore());
  expect(result.current.pages).toEqual(["songs 1", "songs 2"]);
  expect(result.current.done).toBe(true);

  rerender({ kind: "albums" });
  await waitFor(() => expect(result.current.pages).toEqual(["albums 1"]));
});
