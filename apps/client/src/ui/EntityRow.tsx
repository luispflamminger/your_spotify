import clsx from "clsx";
import { ReactNode } from "react";
import { Link } from "react-router-dom";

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
  /** Share of the largest value (0-1), drawn as a bar behind the row. */
  bar?: number;
  /** Checkbox or similar, before the artwork. */
  leading?: ReactNode;
  /** Values or buttons on the right. */
  trailing?: ReactNode;
  size?: number;
}

/** One track, album, artist or playlist in a list. Use inside <EntityList>. */
export function EntityRow({
  name,
  images,
  to,
  detail,
  round,
  rank,
  bar,
  leading,
  trailing,
  size = 48,
}: EntityRowProps) {
  return (
    <li className={s.root}>
      {bar !== undefined && (
        <span
          className={s.bar}
          style={{ transform: `scaleX(${Math.max(0.01, Math.min(1, bar))})` }}
          aria-hidden
        />
      )}
      {leading}
      {rank !== undefined && <span className={s.rank}>{rank}</span>}
      <Artwork images={images} name={name} round={round} size={size} />
      <div className={s.texts}>
        {to ? (
          <Link className={clsx(s.name, s.link)} to={to}>
            {name}
          </Link>
        ) : (
          <span className={s.name}>{name}</span>
        )}
        {detail && <div className={s.detail}>{detail}</div>}
      </div>
      {trailing && <div className={s.trailing}>{trailing}</div>}
    </li>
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
