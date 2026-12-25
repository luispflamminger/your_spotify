import { useEffect, useRef } from "react";

import { genresApi } from "../../services/apis/genres";
import { usePolling, useQuery } from "../../ui";

const POLL_MS = 5000;

/**
 * How many artists the server has looked up. While it works, this calls
 * `reload` each time when more artists got their genres.
 */
export function useGenresProgress(reload: () => unknown) {
  const { data, refetch } = useQuery("genres-progress", genresApi.progress);
  usePolling(
    data !== undefined && (data.running || data.done < data.total),
    refetch,
    POLL_MS,
  );

  const withGenres = data?.withGenres;
  const shown = useRef<number>(undefined);
  useEffect(() => {
    if (shown.current !== undefined && shown.current !== withGenres) {
      void reload();
    }
    shown.current = withGenres;
  }, [withGenres, reload]);
  return data;
}
