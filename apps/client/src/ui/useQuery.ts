import { useCallback, useEffect, useRef, useState } from "react";

interface QueryState<T> {
  data: T | undefined;
  error: Error | undefined;
  loading: boolean;
}

/**
 * Loads data when the component appears and each time `key` changes. The
 * previous data stays while new data loads, so that a page does not flicker;
 * use `loading` to dim it. Answers that arrive late are ignored.
 *
 *   const { data, error, loading, refetch } = useQuery(
 *     `library-${tab}`,
 *     () => libraryApi.overview(tab),
 *   );
 */
export function useQuery<T>(
  key: string | null,
  load: () => Promise<{ data: T }>,
) {
  const [state, setState] = useState<QueryState<T>>({
    data: undefined,
    error: undefined,
    loading: key !== null,
  });
  const latest = useRef(0);
  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
  });

  const refetch = useCallback(async () => {
    latest.current += 1;
    const request = latest.current;
    setState((previous) => ({ ...previous, loading: true }));
    try {
      const { data } = await loadRef.current();
      if (request === latest.current) {
        setState({ data, error: undefined, loading: false });
      }
    } catch (error) {
      if (request === latest.current) {
        setState((previous) => ({
          ...previous,
          error: error as Error,
          loading: false,
        }));
      }
    }
  }, []);

  useEffect(() => {
    if (key === null) {
      return undefined;
    }
    void refetch();
    return () => {
      latest.current += 1;
    };
  }, [key, refetch]);

  /** Changes the data locally, for example after a write that succeeded. */
  const setData = useCallback((change: (data: T) => T) => {
    setState((previous) =>
      previous.data === undefined
        ? previous
        : { ...previous, data: change(previous.data) },
    );
  }, []);

  return { ...state, refetch, setData };
}
