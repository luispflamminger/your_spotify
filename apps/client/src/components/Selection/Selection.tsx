import { ChecklistOutlined, PlaylistAdd } from "@mui/icons-material";

import { useIsGuest } from "../../services/hooks/hooks";
import { setPlaylistContext } from "../../services/redux/modules/playlist/reducer";
import { useAppDispatch } from "../../services/redux/tools";
import { Button, formatPlural } from "../../ui";
import { useSelection } from "./useSelection";

import s from "./index.module.css";

interface SelectionProps {
  selection: ReturnType<typeof useSelection>;
}

/** Starts the selection. Guests cannot change playlists. */
export function SelectButton({ selection }: SelectionProps) {
  const isGuest = useIsGuest();
  if (isGuest) {
    return null;
  }
  return (
    <Button
      variant="ghost"
      size="sm"
      icon={<ChecklistOutlined />}
      aria-pressed={selection.active}
      onClick={selection.active ? selection.stop : selection.start}>
      {selection.active ? "Stop selecting" : "Select"}
    </Button>
  );
}

/** Floats above the page while songs are selected. */
export function SelectionBar({ selection }: SelectionProps) {
  const dispatch = useAppDispatch();
  const { songIds } = selection;
  if (!selection.active) {
    return null;
  }
  return (
    <div className={s.bar} role="region" aria-label="Selected songs">
      <span role="status">
        {songIds.length === 0
          ? "Choose songs from the list"
          : `${formatPlural(songIds.length, "song")} selected`}
      </span>
      <Button size="sm" variant="ghost" onClick={selection.stop}>
        Cancel
      </Button>
      <Button
        size="sm"
        variant="primary"
        icon={<PlaylistAdd />}
        disabled={songIds.length === 0}
        onClick={() => {
          dispatch(setPlaylistContext({ type: "specific", songIds }));
          selection.stop();
        }}>
        Add to a playlist
      </Button>
    </div>
  );
}
