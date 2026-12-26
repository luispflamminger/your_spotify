import { PlayArrow } from "@mui/icons-material";
import { IconButton } from "@mui/material";
import clsx from "clsx";

import { playTrack } from "../../services/redux/modules/user/thunk";
import { useAppDispatch } from "../../services/redux/tools";
import { SpotifyImage } from "../../services/types";
import { Artwork } from "../../ui";

import s from "./index.module.css";

interface PlayButtonProps {
  id: string;
  /** Name of the track. */
  name: string;
  covers: SpotifyImage[];
  className?: string;
}

export default function PlayButton({
  id,
  name,
  covers,
  className,
}: PlayButtonProps) {
  const dispatch = useAppDispatch();

  const play = () => {
    dispatch(playTrack(id));
  };

  return (
    <div className={clsx(s.root, className)}>
      <Artwork images={covers} name={name} size={48} className="play-image" />
      <IconButton onClick={play} className="play-button">
        <PlayArrow className={s.icon} />
      </IconButton>
    </div>
  );
}
