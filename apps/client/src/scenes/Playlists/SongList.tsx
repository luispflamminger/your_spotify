import { Close } from "@mui/icons-material";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";

import { PreviewSong } from "../../services/apis/playlists";
import { Artwork, Button, formatTrackLength } from "../../ui";
import { artistNames } from "../Library/links";

import s from "./SongList.module.css";

interface SongListProps {
  songs: PreviewSong[];
  /** Takes the song out of the playlist. */
  onRemove?: (song: PreviewSong) => void;
}

/** The songs of a playlist, with the reason for each. Changes slide in. */
export function SongList({ songs, onRemove }: SongListProps) {
  const reduced = useReducedMotion();
  const away = { opacity: 0, x: reduced ? 0 : -16 };
  return (
    <ol className={s.list}>
      <AnimatePresence initial={false} mode="popLayout">
        {songs.map((song, index) => (
          <motion.li
            key={song.track.id}
            layout={reduced ? false : "position"}
            initial={away}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0 }}
            transition={{
              duration: 0.28,
              ease: [0.2, 0.8, 0.2, 1],
              // The first rows follow each other, the rest is out of sight.
              delay: Math.min(index, 10) * 0.015,
              layout: { duration: 0.32 },
            }}>
            <span className={s.position}>{index + 1}</span>
            <Artwork
              images={song.track.album.image}
              name={song.track.name}
              size={44}
            />
            <div className={s.texts}>
              <span className={s.name}>
                {song.track.name}
                {song.isNew && <span className={s.new}>New to you</span>}
              </span>
              <span className={s.artists}>
                {artistNames(song.track.artists)}
              </span>
            </div>
            <span className={s.reason}>{song.reason}</span>
            <span className={s.length}>
              {formatTrackLength(song.track.durationMs)}
            </span>
            {onRemove && (
              <Button
                variant="ghost"
                size="sm"
                icon={<Close />}
                aria-label={`Remove ${song.track.name}`}
                onClick={() => onRemove(song)}
              />
            )}
          </motion.li>
        ))}
      </AnimatePresence>
    </ol>
  );
}
