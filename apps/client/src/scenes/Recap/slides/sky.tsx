import { motion } from "motion/react";

import { Daypart } from "../../../services/apis/recap";
import { formatCount, formatShare } from "../../../ui";
import { inPeriod } from "../format";
import { fitText } from "../story/fitText";
import { Cover, EASE, Rise, units, useStill } from "../story/kit";
import { SlideDefinition } from "./definition";

import s from "./sky.module.css";

const PARTS: Record<Daypart, { label: string; hours: string }> = {
  morning: { label: "Mornings", hours: "5:00 to 11:00" },
  day: { label: "Days", hours: "11:00 to 17:00" },
  evening: { label: "Evenings", hours: "17:00 to 23:00" },
  night: { label: "Nights", hours: "23:00 to 5:00" },
};

/** Position of a star in percent. */
const STARS = [
  [6, 20],
  [17, 72],
  [31, 30],
  [44, 84],
  [57, 16],
  [66, 60],
  [79, 26],
  [90, 78],
  [95, 12],
];

export const sky: SlideDefinition<"sky"> = {
  seconds: 11,
  world: "night",
  chrome: { top: "#35120a", topLandscape: "#fff", bottom: "#fff" },
  title: ({ parts }) =>
    parts
      .map(({ part, artist }) => `${PARTS[part].label}: ${artist.name}`)
      .join(". "),
  explain: ({ parts }) => ({
    text: "Not the most played artist of each part of the day, but the one who belongs to it: played then more often than your usual rhythm predicts. Each artist appears once.",
    rows: parts.flatMap(
      ({ part, share, artist, plays, lift }): [string, string][] => [
        [
          `${PARTS[part].label}, ${PARTS[part].hours}`,
          `${formatShare(share)} of all plays`,
        ],
        [
          artist.name,
          `${formatCount(plays)} plays, ${lift.toFixed(1)}× the expected number`,
        ],
      ],
    ),
  }),
  View: function Sky({ slide, recap }) {
    const still = useStill();
    return (
      <div className={s.root}>
        {slide.parts.map(({ part, artist, share }, index) => (
          <motion.section
            key={part}
            className={s.part}
            data-part={part}
            // A part with more music gets more of the sky.
            style={{ flexGrow: 0.7 + share }}
            initial={still ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 1.2, delay: index * 0.9 }}>
            {part === "night" &&
              STARS.map(([x, y]) => (
                <i
                  key={x}
                  className={s.star}
                  style={{ left: `${x}%`, top: `${y}%` }}
                />
              ))}
            <motion.div
              className={s.sun}
              initial={still ? false : { y: "80%", scale: 0.6 }}
              animate={{ y: "0%", scale: 1 }}
              transition={{ duration: 1.6, delay: index * 0.9, ease: EASE }}>
              <Cover images={artist.images} name={artist.name} round />
            </motion.div>
            <Rise at={0.4 + index * 0.9} className={s.words}>
              <span>
                {PARTS[part].label} {index === 0 && inPeriod(recap.period)}
              </span>
              <strong
                style={{
                  fontSize: units(
                    fitText(artist.name, {
                      width: 52,
                      height: 21,
                      max: 12,
                      min: 5,
                    }),
                  ),
                }}>
                {artist.name}
              </strong>
            </Rise>
          </motion.section>
        ))}
      </div>
    );
  },
};
