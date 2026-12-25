import { useCallback, useEffect, useRef, useState } from "react";

interface PagesState<T> {
  pages: T[];
  error: Error | undefined;
  loading: boolean;
  /** The last page is loaded. */
  done: boolean;
}

/**
 * Loads a long list page by page. `load` gets the pages so far and returns the
 * next one, and `isLast` tells whether more can follow. As in useQuery, a new
 * `key` starts again, the old pages stay until the first new one arrives, and
 * late answers are ignored.
 */
export function usePages<T>(
  key: string,
  load: (pages: T[]) => Promise<{ data: T }>,
  isLast: (page: T) => boolean,
) {
  const [state, setState] = useState<PagesState<T>>({
    pages: [],
    error: undefined,
    loading: true,
    done: false,
  });
  const latest = useRef(0);
  const callbacks = useRef({ load, isLast });
  useEffect(() => {
    callbacks.current = { load, isLast };
  });

  const loadAfter = useCallback(async (before: T[]) => {
    latest.current += 1;
    const request = latest.current;
    setState((previous) => ({ ...previous, error: undefined, loading: true }));
    try {
      const { data } = await callbacks.current.load(before);
      if (request === latest.current) {
        setState({
          pages: [...before, data],
          error: undefined,
          loading: false,
          done: callbacks.current.isLast(data),
        });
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
    void loadAfter([]);
    return () => {
      latest.current += 1;
    };
  }, [key, loadAfter]);

  return {
    ...state,
    /** The first page of a new key is on its way, `pages` are the old ones. */
    refetch: () => loadAfter([]),
    loadMore: () => loadAfter(state.pages),
  };
}
