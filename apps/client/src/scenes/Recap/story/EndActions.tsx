import { PlaylistAdd, Replay } from "@mui/icons-material";
import { useDispatch } from "react-redux";

import { Recap } from "../../../services/apis/recap";
import { useIsGuest } from "../../../services/hooks/hooks";
import { setPlaylistContext } from "../../../services/redux/modules/playlist/reducer";

import s from "./EndActions.module.css";

const PLAYLIST_SONGS = 50;

interface EndActionsProps {
  recap: Recap;
  onReplay: () => void;
}

/** What the user can do after the last slide. */
export function EndActions({ recap, onReplay }: EndActionsProps) {
  const dispatch = useDispatch();
  const isGuest = useIsGuest();
  const createPlaylist = () =>
    dispatch(
      setPlaylistContext({
        type: "top",
        nb: PLAYLIST_SONGS,
        interval: {
          start: Date.parse(recap.start),
          end: Date.parse(recap.end),
        },
      }),
    );
  return (
    <div className={s.root}>
      {!isGuest && (
        <button type="button" className={s.primary} onClick={createPlaylist}>
          <PlaylistAdd />
          Make a playlist
        </button>
      )}
      <button type="button" onClick={onReplay}>
        <Replay />
        Watch again
      </button>
    </div>
  );
}
