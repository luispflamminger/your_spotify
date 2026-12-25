import clsx from "clsx";
import { motion } from "motion/react";

import { formatCount, formatShare } from "../../../ui";
import { inPeriod } from "../format";
import { Cover, EASE, Rise, useStill, Words } from "../story/kit";
import { SlideDefinition } from "./definition";

import l from "./layout.module.css";
import s from "./skips.module.css";

export const skips: SlideDefinition<"skips"> = {
  seconds: 9,
  world: "mint",
  title: ({ skips: count, starts }) =>
    `You skipped ${formatShare(count / starts)} of the songs that began`,
  explain: ({ starts, skips: count, loyal, restless }) => ({
    text: "A song counts as skipped when it played for less than 30 seconds. Only imported plays have this information. Artists need at least 30 starts to be shown.",
    rows: [
      ["Songs that began", formatCount(starts)],
      ["Skipped", formatCount(count)],
      ...[loyal, restless].map((entry): [string, string] => [
        entry.artist.name,
        `${formatCount(entry.skips)} of ${formatCount(entry.starts)} skipped`,
      ]),
    ],
  }),
  View: function Skips({ slide, recap }) {
    const still = useStill();
    const share = slide.skips / slide.starts;
    const skipped = Math.round(share * 100);
    const rate = (entry: typeof slide.loyal) => entry.skips / entry.starts;
    return (
      <div className={l.split}>
        <div className={l.head}>
          <Words
            as="h2"
            text={`${skipped} of 100 songs never got a chance`}
            fit={{ width: 88, height: 40, max: 14 }}
          />
          <Rise at={0.7} className={l.text}>
            Skipped within 30 seconds {inPeriod(recap.period)}.
          </Rise>
          <div className={s.artists}>
            {[slide.loyal, slide.restless].map((entry, index) => (
              <Rise key={entry.artist.id} at={2.2 + index * 0.4}>
                <Cover
                  images={entry.artist.images}
                  name={entry.artist.name}
                  round
                />
                <p>
                  <strong>{entry.artist.name}</strong>
                  {index === 0
                    ? entry.skips === 0
                      ? "You never skipped them."
                      : `Your safest artist: ${formatShare(rate(entry))} skipped.`
                    : `${formatShare(rate(entry))} skipped, and still you pressed play.`}
                </p>
              </Rise>
            ))}
          </div>
        </div>
        <div className={s.grid} aria-hidden>
          {Array.from({ length: 100 }, (_, index) => {
            const isSkipped = index < skipped;
            return (
              <motion.svg
                key={index}
                viewBox="0 0 20 20"
                className={clsx({ [s.skipped!]: isSkipped })}
                initial={still ? false : { opacity: 0, x: "-120%" }}
                animate={{ opacity: 1, x: "0%" }}
                transition={{
                  duration: 0.4,
                  delay: 0.5 + index * 0.014,
                  ease: EASE,
                }}>
                {isSkipped ? (
                  <path d="M1 3L9 10L1 17ZM9 3L16 10L9 17ZM16.5 3H19V17H16.5Z" />
                ) : (
                  <path d="M4 2L18 10L4 18Z" />
                )}
              </motion.svg>
            );
          })}
        </div>
      </div>
    );
  },
};
