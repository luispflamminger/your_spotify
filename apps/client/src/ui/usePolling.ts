import { useEffect } from "react";

/** Calls `refetch` again and again while the page waits for the server. */
export function usePolling(
  waiting: boolean,
  refetch: () => unknown,
  everyMs: number,
) {
  useEffect(() => {
    if (!waiting) {
      return undefined;
    }
    const timer = setInterval(() => void refetch(), everyMs);
    return () => clearInterval(timer);
  }, [waiting, refetch, everyMs]);
}
