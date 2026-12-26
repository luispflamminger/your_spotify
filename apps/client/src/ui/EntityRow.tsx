import { PlayArrow } from "@mui/icons-material";
import clsx from "clsx";
import { ReactNode } from "react";
import { Link } from "react-router-dom";

import { directionOf } from "../services/bidi";
import { SpotifyImage } from "../services/types";
import { Artwork } from "./Artwork";

import s from "./EntityRow.module.css";

interface EntityRowProps {
  name: string;
  images: SpotifyImage[] | string | null | undefined;
  /** Page of the entity. */
  to?: string;
  detail?: ReactNode;
  round?: boolean;
  /** Position in a ranking. */
  rank?: number;
  /** Places won since the period before (negative: lost), or a new entry. */
  change?: number | "new";
  /** Share of the largest value (0-1), drawn as a bar behind the row. */
  bar?: number;
  /** The entity that the page is about. */
  current?: boolean;
  /** Something small before the artwork. */
  leading?: ReactNode;
  /** Values or buttons on the right. */
  trailing?: ReactNode;
  size?: number;
  /** Shows a play button on the artwork when the mouse is over the row. */
  onPlay?: () => void;
  /** Turns the row into a checkbox. `range` is true with the shift key. */
  selection?: { selected: boolean; onToggle: (range: boolean) => void };
}

/** One track, album, artist or playlist in a list. Use inside <EntityList>. */
export function EntityRow({
  name,
  images,
  to,
  detail,
  round,
  rank,
  change,
  bar,
  current,
  leading,
  trailing,
  size = 48,
  onPlay,
  selection,
}: EntityRowProps) {
  return (
    <li
      className={clsx(s.root, {
        [s.selected!]: selection?.selected,
        [s.current!]: current,
      })}
      aria-current={current}>
      {bar !== undefined && (
        <span
          className={s.bar}
          style={{ transform: `scaleX(${Math.max(0.01, Math.min(1, bar))})` }}
          aria-hidden
        />
      )}
      {selection && (
        <input
          type="checkbox"
          className={s.checkbox}
          aria-label={`Select ${name}`}
          checked={selection.selected}
          // A change event does not know about the shift key.
          onClick={(event) => selection.onToggle(event.shiftKey)}
          onChange={() => {}}
        />
      )}
      {leading}
      {rank !== undefined && (
        <span
          className={clsx(s.rank, { [s.withchange!]: change !== undefined })}>
          {rank}
          {change !== undefined && <Change value={change} />}
        </span>
      )}
      <span className={s.artwork}>
        <Artwork images={images} name={name} round={round} size={size} />
        {onPlay && !selection && (
          <button
            type="button"
            className={s.play}
            aria-label={`Play ${name}`}
            onClick={onPlay}>
            <PlayArrow />
          </button>
        )}
      </span>
      <div className={s.texts}>
        {to && !selection ? (
          <Link
            className={clsx(s.name, s.link)}
            to={to}
            dir={directionOf(name)}>
            {name}
          </Link>
        ) : (
          <span className={s.name} dir={directionOf(name)}>
            {name}
          </span>
        )}
        {detail && <div className={s.detail}>{detail}</div>}
      </div>
      {trailing && <div className={s.trailing}>{trailing}</div>}
    </li>
  );
}

const MAX_CHANGE = 99;

function Change({ value }: { value: number | "new" }) {
  if (value === "new") {
    return <small className={s.new}>New</small>;
  }
  if (value === 0) {
    return (
      <small title="Same place as before" aria-label="same place as before">
        –
      </small>
    );
  }
  const places = Math.abs(value);
  // The exact number says nothing in the far end of a long ranking.
  const short = places > MAX_CHANGE ? `${MAX_CHANGE}+` : places;
  const text = `${places} ${places === 1 ? "place" : "places"} ${value > 0 ? "up" : "down"}`;
  return (
    <small
      className={value > 0 ? s.up : s.down}
      title={`${text} since the period before`}
      aria-label={text}>
      {value > 0 ? "▲" : "▼"}
      {short}
    </small>
  );
}

export function EntityList({
  children,
  ordered,
}: {
  children: ReactNode;
  ordered?: boolean;
}) {
  const Tag = ordered ? "ol" : "ul";
  return <Tag className={s.list}>{children}</Tag>;
}
