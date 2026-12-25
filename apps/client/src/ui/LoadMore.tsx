import { useEffect, useRef } from "react";

import { ErrorState, SkeletonRows } from "./states";

interface LoadMoreProps {
  /** The result of usePages. */
  list: {
    pages: unknown[];
    error: Error | undefined;
    loading: boolean;
    done: boolean;
    loadMore: () => unknown;
  };
  /** What the list contains, for example "more songs". */
  what: string;
}

/** The end of a long list. Loads the next page before the reader is there. */
export function LoadMore({ list, what }: LoadMoreProps) {
  const ref = useRef<HTMLDivElement>(null);
  const { loadMore } = list;
  const waiting = !list.loading && !list.done && !list.error;

  // Runs again after each page, because the observer only reports changes: a
  // short page can leave the end of the list in view.
  useEffect(() => {
    if (!waiting || !ref.current) {
      return undefined;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          observer.disconnect();
          loadMore();
        }
      },
      { rootMargin: "800px" },
    );
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [waiting, loadMore]);

  if (list.done) {
    return null;
  }
  return (
    <div ref={ref}>
      {list.error ? (
        <ErrorState what={what} onRetry={loadMore} />
      ) : (
        <SkeletonRows count={list.pages.length > 0 ? 2 : 10} />
      )}
    </div>
  );
}
