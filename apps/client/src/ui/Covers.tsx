import { ReactNode } from "react";
import { Link } from "react-router-dom";

import { directionOf } from "../services/bidi";
import { SpotifyImage } from "../services/types";
import { Artwork } from "./Artwork";

import s from "./Covers.module.css";

interface CoverProps {
  images: SpotifyImage[] | null | undefined;
  name: string;
  to: string;
  detail?: ReactNode;
  round?: boolean;
}

/** One large cover with its name. Use inside <CoverGrid>. */
export function Cover({ images, name, to, detail, round }: CoverProps) {
  return (
    <Link to={to} className={s.cover}>
      <Artwork images={images} name={name} size="fill" round={round} />
      <strong dir={directionOf(name)}>{name}</strong>
      {detail && <span className={s.detail}>{detail}</span>}
    </Link>
  );
}

/** Up to six covers in a row, three on a tablet, two on a phone. */
export function CoverGrid({ children }: { children: ReactNode }) {
  return <div className={s.grid}>{children}</div>;
}
