import { Check, Close } from "@mui/icons-material";
import clsx from "clsx";
import { motion, useReducedMotion } from "motion/react";

import { InboxItem } from "../../../services/apis/playlists";
import { Artwork, Button, formatRelative, formatShare } from "../../../ui";
import { artistNames } from "../../Library/links";

import s from "./Inbox.module.css";

/** The app never knows for certain. */
const MAX_SHOWN = 0.99;

interface SongCardProps {
  item: InboxItem;
  /** The keyboard works on this song. */
  active: boolean;
  chosen: string[];
  nameOf: (playlistId: string) => string;
  onActivate: () => void;
  onToggle: (playlistId: string) => void;
  onAccept: () => void;
  onDismiss: () => void;
}

export function SongCard({
  item: { track, likedAt, origin, targets },
  active,
  chosen,
  nameOf,
  onActivate,
  onToggle,
  onAccept,
  onDismiss,
}: SongCardProps) {
  const reduced = useReducedMotion();
  const explained =
    targets.find((target) => chosen.includes(target.playlistId)) ?? targets[0]!;
  return (
    <motion.li
      layout={reduced ? false : "position"}
      exit={{ opacity: 0, x: reduced ? 0 : 60 }}
      transition={{ duration: 0.24, ease: [0.2, 0.8, 0.2, 1] }}
      className={clsx(s.song, { [s.active!]: active })}
      aria-current={active || undefined}
      onPointerDown={onActivate}>
      <Artwork images={track.album.image} name={track.name} size={64} />
      <div className={s.texts}>
        <strong>{track.name}</strong>
        <span>
          {artistNames(track.artists)}
          <span className={s.liked}>
            {origin === "new"
              ? "Just liked"
              : `Liked ${formatRelative(likedAt)}`}
          </span>
        </span>
      </div>
      <div className={s.targets}>
        <div className={s.chips}>
          {targets.map(({ playlistId, confidence }) => {
            const selected = chosen.includes(playlistId);
            return (
              <button
                key={playlistId}
                type="button"
                className={clsx(s.target, { [s.chosen!]: selected })}
                aria-pressed={selected}
                onClick={() => onToggle(playlistId)}>
                {selected && <Check />}
                <span>{nameOf(playlistId)}</span>
                <small>{formatShare(Math.min(confidence, MAX_SHOWN))}</small>
              </button>
            );
          })}
        </div>
        <p>{explained.reasons.join(" · ")}</p>
      </div>
      <div className={s.buttons}>
        <Button
          icon={<Check />}
          disabled={chosen.length === 0}
          onClick={onAccept}>
          Add
        </Button>
        <Button
          variant="ghost"
          icon={<Close />}
          aria-label={`Skip ${track.name}`}
          onClick={onDismiss}
        />
      </div>
    </motion.li>
  );
}
