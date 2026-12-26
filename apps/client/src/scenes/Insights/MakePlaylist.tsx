import { PlaylistAdd } from "@mui/icons-material";

import { setPlaylistContext } from "../../services/redux/modules/playlist/reducer";
import { useAppDispatch } from "../../services/redux/tools";
import { Button } from "../../ui";

/** Opens the dialog of the app that makes a playlist of these songs. */
export function MakePlaylist({
  songIds,
  primary,
}: {
  songIds: string[];
  primary?: boolean;
}) {
  const dispatch = useAppDispatch();
  return (
    <Button
      variant={primary ? "primary" : "secondary"}
      icon={<PlaylistAdd />}
      disabled={songIds.length === 0}
      onClick={() =>
        dispatch(setPlaylistContext({ type: "specific", songIds }))
      }>
      Make a playlist
    </Button>
  );
}
