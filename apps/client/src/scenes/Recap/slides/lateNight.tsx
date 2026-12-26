import { motion } from "motion/react";

import { formatPlural } from "../../../ui";
import { hash } from "../art/color";
import { formatDate, formatHour, formatTime, inPeriod, times } from "../format";
import { Rise, useStill, Words } from "../story/kit";
import { SlideDefinition } from "./definition";

import s from "./lateNight.module.css";
import l from "./layout.module.css";

const COLUMNS = 11;
const ROWS = 9;
const WINDOWS = COLUMNS * ROWS;
/** The order in which the windows light up: random, but always the same. */
const ORDER = Array.from({ length: WINDOWS }, (_, index) => index).sort(
  (a, b) => hash(`w${a}`) - hash(`w${b}`),
);

export const lateNight: SlideDefinition<"lateNight"> = {
  seconds: 9,
  world: "night",
  title: ({ at, nights }, { timezone }) =>
    `${formatPlural(nights, "night")} with music after two, the latest until ${formatTime(at, timezone)}`,
  explain: (slide, { timezone }) => ({
    text: `Nights with a song between ${formatHour(2)} and ${formatHour(5)}. The latest song is the one closest to ${formatHour(5)}; after that, the morning begins.`,
    rows: [
      ["Nights", String(slide.nights)],
      ["Latest song", slide.track.name],
      [
        "When",
        `${formatDate(slide.at, timezone, "full")}, ${formatTime(slide.at, timezone)}`,
      ],
      [
        "Most played at this time",
        `${slide.favourite.name}, ${slide.favourite.plays}×`,
      ],
    ],
  }),
  View: function LateNight({ slide, recap }) {
    const still = useStill();
    const lit = new Map(
      ORDER.slice(0, slide.nights).map((position, order) => [position, order]),
    );
    return (
      <div className={s.root}>
        <div className={s.sky}>
          <Rise className={s.clock} scale={0.9}>
            {formatTime(slide.at, recap.timezone)}
          </Rise>
          <Words
            as="h2"
            at={0.4}
            text="and still one more song"
            fit={{ width: 88, height: 12, max: 8 }}
          />
          <Rise at={0.8} className={l.text}>
            The latest was <strong>{slide.track.name}</strong> by{" "}
            {slide.track.artist.name}, on{" "}
            {formatDate(slide.at, recap.timezone, "full")}.
          </Rise>
        </div>
        <div className={s.house}>
          <div className={s.windows} aria-hidden>
            {Array.from({ length: WINDOWS }, (_, index) => {
              const order = lit.get(index);
              return (
                <span key={index}>
                  {order !== undefined && (
                    <motion.i
                      initial={still ? false : { opacity: 0 }}
                      animate={{ opacity: 1 }}
                      transition={{
                        duration: 0.15,
                        delay: 1.2 + (order / lit.size) * 3,
                      }}
                    />
                  )}
                </span>
              );
            })}
          </div>
          <Rise at={1.6} className={s.caption}>
            <strong>
              {formatPlural(slide.nights, "night")} with music after two{" "}
              {inPeriod(recap.period)}
            </strong>
            {slide.nights <= WINDOWS && ", one window for each"}. Most of all{" "}
            {slide.favourite.name}, {times(slide.favourite.plays)}.
          </Rise>
        </div>
      </div>
    );
  },
};
