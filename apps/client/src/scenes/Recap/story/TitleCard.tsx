import { Close } from "@mui/icons-material";
import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";

import { WORLDS, worldStyle } from "../art/worlds";
import { periodTitle } from "../format";
import { fitText } from "./fitText";
import { units } from "./kit";

import story from "./Story.module.css";
import s from "./TitleCard.module.css";

interface TitleCardProps {
  period: string;
  onClose: () => void;
}

/** Shown while the story loads: already full screen, so nothing jumps. */
export function TitleCard({ period, onClose }: TitleCardProps) {
  const root = useRef<HTMLDivElement>(null);
  // The period comes from the address and can be anything.
  const title = /^(all|\d{4}(-(0[1-9]|1[0-2]))?)$/.test(period)
    ? periodTitle(period)
    : "Recap";
  useEffect(() => root.current?.focus(), []);
  return createPortal(
    <div
      ref={root}
      className={story.root}
      style={worldStyle(WORLDS.night)}
      role="dialog"
      aria-modal
      aria-busy
      aria-label={`Recap: ${title}`}
      tabIndex={-1}
      onKeyDown={(event) => event.key === "Escape" && onClose()}>
      <div className={story.stage}>
        <div className={s.root}>
          <strong
            style={{
              fontSize: units(
                fitText(title, { width: 88, height: 60, max: 46, min: 12 }),
              ),
            }}>
            {title}
          </strong>
          <div className={s.bars} aria-hidden>
            {["#ff7f55", "#ffcf4a", "#bce7cd", "#7fc4ff", "#ffb5c4"].map(
              (color) => (
                <i key={color} style={{ background: color }} />
              ),
            )}
          </div>
          <p role="status">Listening back</p>
        </div>
      </div>
      <button
        type="button"
        className={s.close}
        aria-label="Close the recap"
        onClick={onClose}>
        <Close />
      </button>
    </div>,
    document.body,
  );
}
