import { Release } from "../../services/apis/radar";
import { Artwork } from "../../ui";
import { formatDay } from "./dates";

import s from "./releases.module.css";

export const TYPE_NAMES: Record<Release["type"], string> = {
  album: "Album",
  ep: "EP",
  single: "Single",
  compilation: "Compilation",
};

export const artistNames = ({ artists }: Release) =>
  artists.map(({ name }) => name).join(", ");

interface ReleaseCoverProps {
  release: Release;
  onOpen: () => void;
}

/** A cover on the wall. The details open in a dialog. */
export function ReleaseCover({ release, onOpen }: ReleaseCoverProps) {
  const isNew = !release.seen && !release.listened;
  const details = [
    TYPE_NAMES[release.type],
    formatDay(release.releaseDate),
    release.isNewEdition && "new edition",
    release.listened && "played",
  ].filter(Boolean);
  return (
    <button type="button" className={s.cover} onClick={onOpen}>
      <Artwork images={release.images} name={release.title} size="fill" />
      <strong>
        {isNew && <span className={s.dot} role="img" aria-label="New" />}
        {release.title}
      </strong>
      <span>{artistNames(release)}</span>
      <small>{details.join(" · ")}</small>
    </button>
  );
}
