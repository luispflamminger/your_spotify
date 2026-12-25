import { useEffect, useRef } from "react";

import { insightsApi, Reports } from "../../services/apis/insights";
import { useQuery } from "../../ui";

const WAIT_MS = 1500;
/** A report takes a second or two. After this, something is wrong. */
const MAX_TRIES = 30;

/** A report of the server. While the server updates it, this asks again. */
export function useReport<Name extends keyof Reports>(name: Name) {
  const query = useQuery(name, () => insightsApi.report(name));
  const { data, refetch } = query;
  const tries = useRef(0);

  useEffect(() => {
    if (!data?.updating || tries.current >= MAX_TRIES) {
      return undefined;
    }
    tries.current += 1;
    const timer = setTimeout(refetch, WAIT_MS);
    return () => clearTimeout(timer);
  }, [data, refetch]);

  return query;
}
