import clsx from "clsx";

import { AlbumProgress } from "../../../services/apis/library";

import s from "./Coverage.module.css";

/** One mark for each song of an album: liked, only heard, or new. */
export function Coverage({
  album: { liked, heard, totalTracks },
}: {
  album: AlbumProgress;
}) {
  return (
    <span className={s.root} aria-hidden>
      {Array.from({ length: totalTracks }, (_, index) => (
        <span
          key={index}
          className={clsx({
            [s.liked!]: index < liked,
            [s.heard!]: index >= liked && index < heard,
          })}
        />
      ))}
    </span>
  );
}

export function CoverageLegend() {
  return (
    <p className={s.legend}>
      <span>
        <i className={s.liked} /> liked
      </span>
      <span>
        <i className={s.heard} /> heard
      </span>
      <span>
        <i /> new to you
      </span>
    </p>
  );
}
