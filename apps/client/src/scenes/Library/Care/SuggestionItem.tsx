import { Check, Close } from "@mui/icons-material";
import clsx from "clsx";
import { motion, useReducedMotion } from "motion/react";
import { ReactNode } from "react";
import { Link } from "react-router-dom";

import { SongVersion, Suggestion } from "../../../services/apis/library";
import { Artwork, Button, formatPlural, formatTrackLength } from "../../../ui";
import { pageOf } from "./rules";

import s from "./SuggestionItem.module.css";

interface SuggestionItemProps {
  suggestion: Suggestion;
  verb: string;
  /** Without actions, the item only shows what a rule would find. */
  actions?: {
    selected: boolean;
    onSelect: (selected: boolean) => void;
    onAccept: () => void;
    onDismiss: () => void;
  };
  /** For duplicates: ID of the version that stays. */
  keep: string;
  onKeep: (id: string) => void;
  busy: boolean;
}

export function SuggestionItem({
  suggestion: { key, entry, subtitle, reason, versions },
  verb,
  actions,
  keep,
  onKeep,
  busy,
}: SuggestionItemProps) {
  const reduced = useReducedMotion();
  return (
    <motion.li
      className={clsx(s.root, { [s.selected!]: actions?.selected })}
      layout={reduced ? false : "position"}
      exit={{ opacity: 0, scale: reduced ? 1 : 0.96 }}
      transition={{ duration: 0.2, ease: [0.2, 0.8, 0.2, 1] }}>
      <Cover actions={actions} name={entry.name}>
        <Artwork
          images={entry.image}
          name={entry.name}
          size={72}
          round={entry.kind === "artist"}
        />
      </Cover>
      <div className={s.texts}>
        <Link to={pageOf(entry)}>{entry.name}</Link>
        {subtitle && <span className={s.subtitle}>{subtitle}</span>}
        <span className={s.reason}>{reason}</span>
      </div>
      {actions && (
        <div className={s.actions}>
          <Button
            size="sm"
            disabled={busy}
            aria-label={`${verb} ${entry.name}`}
            onClick={actions.onAccept}>
            {verb}
            {versions && versions.length > 2 && ` ${versions.length - 1}`}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            icon={<Close />}
            disabled={busy}
            aria-label={`Dismiss ${entry.name}`}
            title="Dismiss"
            onClick={actions.onDismiss}
          />
        </div>
      )}
      {versions && (
        <fieldset className={s.versions} disabled={!actions || busy}>
          <legend>Keep</legend>
          {versions.map((version) => (
            <label key={version.id}>
              <input
                type="radio"
                name={`keep-${key}`}
                checked={version.id === keep}
                onChange={() => onKeep(version.id)}
              />
              <Artwork images={version.image} name={version.album} size={40} />
              <span>
                <span className={s.album}>{version.album}</span>
                <span className={s.details}>{describe(version)}</span>
              </span>
            </label>
          ))}
        </fieldset>
      )}
    </motion.li>
  );
}

/** The artwork is the checkbox, so that it is easy to hit. */
function Cover({
  actions,
  name,
  children,
}: {
  actions: SuggestionItemProps["actions"];
  name: string;
  children: ReactNode;
}) {
  if (!actions) {
    return <span className={s.cover}>{children}</span>;
  }
  return (
    <label className={s.cover}>
      <input
        type="checkbox"
        checked={actions.selected}
        aria-label={`Select ${name}`}
        onChange={(event) => actions.onSelect(event.target.checked)}
      />
      {children}
      <span className={s.mark} aria-hidden>
        <Check />
      </span>
    </label>
  );
}

const TYPES: Record<string, string> = {
  album: "Album",
  single: "Single",
  compilation: "Compilation",
};

const describe = (version: SongVersion) =>
  [
    TYPES[version.albumType] ?? "Release",
    version.releaseDate?.slice(0, 4),
    formatTrackLength(version.durationMs),
    version.plays === 0 ? "never played" : formatPlural(version.plays, "play"),
  ]
    .filter(Boolean)
    .join(", ");
