import { useEffect, useState } from "react";

import {
  playlistsApi,
  SmartPlaylistInput,
} from "../../services/apis/playlists";
import { useQuery } from "../../ui";

/** A slider sends many values while it moves. */
const PAUSE_MS = 220;

interface PreviewOptions {
  excluded: string[];
  discover: boolean;
}

/** The songs of a playlist that is not saved, updated with each change. */
export function usePreview(
  playlist: SmartPlaylistInput | undefined,
  options: PreviewOptions,
) {
  const current = playlist ? JSON.stringify({ playlist, options }) : null;
  const [key, setKey] = useState(current);
  useEffect(() => {
    const timer = setTimeout(() => setKey(current), PAUSE_MS);
    return () => clearTimeout(timer);
  }, [current]);

  const query = useQuery(key, () => {
    const request = JSON.parse(key!) as {
      playlist: SmartPlaylistInput;
      options: PreviewOptions;
    };
    return playlistsApi.preview(request.playlist, request.options);
  });
  return { ...query, loading: query.loading || key !== current };
}
