import clsx from "clsx";
import { motion } from "motion/react";

import { formatPlural } from "../../../ui";
import { formatDay, formatTime, times } from "../format";
import { Cover, EASE, Rise, useStill, Words } from "../story/kit";
import { SlideDefinition } from "./definition";

import l from "./layout.module.css";
import s from "./obsession.module.css";

/** More lines would be too thin to read. */
const MAX_LINES = 22;

export const obsession: SlideDefinition<"obsession"> = {
  seconds: 9,
  world: "rose",
  artwork: { images: (slide) => slide.track.images, mood: "vivid" },
  title: ({ track, date, times: plays }) =>
    `On ${formatDay(date, "full")} you played ${track.name} ${times(plays.length)}`,
  explain: (slide, { timezone }) => ({
    text: "The day on which one song played more often than any other song on any other day. A day begins at midnight.",
    rows: [
      ["Day", formatDay(slide.date, "full")],
      ["Plays of the song", String(slide.times.length)],
      ["All plays of the day", String(slide.dayPlays)],
      [
        "First and last time",
        `${formatTime(slide.times[0]!, timezone)} and ${formatTime(slide.times.at(-1)!, timezone)}`,
      ],
    ],
  }),
  View: function Obsession({ slide, recap }) {
    const still = useStill();
    const { track } = slide;
    const lines = slide.times.slice(0, MAX_LINES);
    return (
      <div className={l.split}>
        <div className={l.head}>
          <div className={s.title}>
            <Words
              as="h2"
              text={`${slide.times.length} times in one day`}
              fit={{ width: 60, height: 32, max: 15 }}
            />
            <Rise y={-20} rotate={12}>
              <Cover images={track.images} name={track.name} />
            </Rise>
          </div>
          <Rise at={0.6} className={l.text}>
            On {formatDay(slide.date, "full")}, <strong>{track.name}</strong> by{" "}
            {track.artist.name}{" "}
            {slide.dayPlays > slide.times.length
              ? `came back again and again, between ${formatPlural(slide.dayPlays - slide.times.length, "other play")}.`
              : "was the only song."}
          </Rise>
        </div>
        <ol
          className={s.lines}
          style={{ "--lines": Math.max(lines.length, 6) } as object}>
          {lines.map((at, index) => (
            <motion.li
              key={at}
              className={clsx({ [s.last!]: index === lines.length - 1 })}
              initial={still ? false : { x: index % 2 ? "100%" : "-100%" }}
              animate={{ x: "0%" }}
              transition={{
                duration: 0.55,
                delay: 0.9 + index * (2.8 / lines.length),
                ease: EASE,
              }}>
              <time>{formatTime(at, recap.timezone)}</time>
              <span>{track.name}</span>
              <span aria-hidden>{track.name}</span>
              <span aria-hidden>{track.name}</span>
            </motion.li>
          ))}
        </ol>
      </div>
    );
  },
};
