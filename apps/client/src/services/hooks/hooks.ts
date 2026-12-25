import { useSyncExternalStore } from "react";
import { useSelector } from "react-redux";
import { useLocation } from "react-router-dom";

import { detailIntervalToQuery } from "../intervals";
import {
  selectDarkMode,
  selectIntervalDetail,
  selectIsPublic,
  selectUser,
} from "../redux/modules/user/selector";

/** Address of the current page for a guest, with the time range. */
export function useShareLink() {
  const user = useSelector(selectUser);
  const interval = useSelector(selectIntervalDetail);
  const { pathname, search } = useLocation();

  if (!user?.publicToken) {
    return undefined;
  }
  const query = new URLSearchParams(search);
  Object.entries(detailIntervalToQuery(interval, "g")).forEach(([key, value]) =>
    query.set(key, value),
  );
  query.set("token", user.publicToken);
  return `${window.location.origin}${pathname}?${query.toString()}`;
}

/** Somebody who came with a public link can look, but not change anything. */
export function useIsGuest() {
  const user = useSelector(selectUser);
  const isPublic = useSelector(selectIsPublic);
  return isPublic || Boolean(user?.isGuest);
}

export function useMediaQuery(query: string) {
  return useSyncExternalStore(
    (onChange) => {
      const media = window.matchMedia(query);
      media.addEventListener("change", onChange);
      return () => media.removeEventListener("change", onChange);
    },
    () => window.matchMedia(query).matches,
  );
}

export function useIsDark() {
  const mode = useSelector(selectDarkMode);
  const systemIsDark = useMediaQuery("(prefers-color-scheme: dark)");
  return mode === "dark" || (mode === "follow" && systemIsDark);
}
