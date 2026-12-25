import { motion, useTransform } from "motion/react";

import { formatCount, formatPlural } from "../../../ui";
import { dayStyle, formatDate, formatTime, inPeriod, times } from "../format";
import { Cover, EASE, Rise, useProgress, useStill, Words } from "../story/kit";
import { SlideDefinition } from "./definition";

import l from "./layout.module.css";
import s from "./lightning.module.css";

const HOURS_72 = 72 * 3_600_000;
const HEIGHT = 300;

/** A bolt from above to below: each corner is one play. */
/** More corners would make a bush and not a lightning. */
const MAX_CORNERS = 12;

function buildBolt(all: string[]) {
  const step = Math.max(1, (all.length - 1) / (MAX_CORNERS - 1));
  const at = all.filter(
    (_, index) => Math.floor(index / step) !== Math.floor((index - 1) / step),
  );
  const first = Date.parse(at[0]!);
  const corners = at.map((time, index) => {
    // Half by time and half by order: plays that follow each other would
    // otherwise be one point.
    const byTime = (Date.parse(time) - first) / HOURS_72;
    const byOrder = index / Math.max(1, at.length - 1);
    const y = 12 + (HEIGHT - 24) * (0.35 * byTime + 0.65 * byOrder);
    const side = index % 2 === 0 ? 1 : -1;
    const reach = 16 + ((index * 37) % 23);
    return { x: 50 + side * reach, y };
  });
  return {
    corners,
    path: `M50 -20${corners.map(({ x, y }) => `L${x} ${y}`).join("")}`,
  };
}

export const lightning: SlideDefinition<"lightning"> = {
  seconds: 9,
  world: "night",
  artwork: { images: (slide) => slide.track.images, mood: "vivid" },
  title: ({ track, times: at }) =>
    `Love at first listen: ${track.name}, ${times(at.length)} in three days`,
  explain: (slide, { period, timezone }) => ({
    text: "Of all songs that you heard for the first time, the one with the most plays in its first 72 hours.",
    rows: [
      [
        "First play",
        `${formatDate(slide.firstAt, timezone, "short")}, ${formatTime(slide.firstAt, timezone)}`,
      ],
      ["Plays in 72 hours", formatCount(slide.times.length)],
      [`All plays ${inPeriod(period)}`, formatCount(slide.plays)],
    ],
  }),
  View: function Lightning({ slide, recap }) {
    const still = useStill();
    const { track, times: at } = slide;
    const progress = useProgress(1.1, 1.1, true);
    const { path, corners } = buildBolt(at);
    return (
      <div className={s.root}>
        <svg
          viewBox={`0 0 100 ${HEIGHT}`}
          preserveAspectRatio="none"
          className={s.bolt}
          aria-hidden>
          <motion.path
            d={path}
            className={s.line}
            style={{ pathLength: useTransform(progress, [0, 1], [0.02, 1]) }}
          />
        </svg>
        <div className={s.marks} aria-hidden>
          {corners.map(({ x, y }, index) => (
            <motion.span
              key={index}
              style={{ left: `${x}%`, top: `${(y / HEIGHT) * 100}%` }}
              initial={still ? false : { opacity: 0, scale: 0 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{
                duration: 0.35,
                delay: 1.2 + (index / corners.length) * 1.1,
                ease: EASE,
              }}
            />
          ))}
        </div>
        <div className={s.words}>
          <Rise className={l.text}>
            You met on{" "}
            {formatDate(slide.firstAt, recap.timezone, dayStyle(recap.kind))} at{" "}
            {formatTime(slide.firstAt, recap.timezone)}.
          </Rise>
          <div className={s.song}>
            <Cover
              images={track.images}
              name={track.name}
              className={s.cover}
            />
            <div>
              <Words
                as="h2"
                at={0.3}
                text={track.name}
                fit={{ width: 60, height: 32, max: 14, min: 5 }}
              />
              <Rise at={0.8} className={s.artist}>
                {track.artist.name}
              </Rise>
            </div>
          </div>
          <Rise at={2.4} className={s.result}>
            <strong>{at.length}×</strong>
            <span>
              in three days
              <small>
                {slide.plays > at.length
                  ? `and ${formatPlural(slide.plays, "play")} in total ${inPeriod(recap.period)}`
                  : `and no more ${inPeriod(recap.period)}`}
              </small>
            </span>
          </Rise>
        </div>
      </div>
    );
  },
};
