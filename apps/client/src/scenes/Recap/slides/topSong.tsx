import { motion } from "motion/react";

import { Recap, SlideOf } from "../../../services/apis/recap";
import { formatCount, formatListening, formatPlural } from "../../../ui";
import {
  dayStyle,
  formatBucket,
  formatDate,
  formatDay,
  formatMinutes,
  inPeriod,
  times,
} from "../format";
import { Cover, Rise, useStill, Words } from "../story/kit";
import { SlideDefinition } from "./definition";

import l from "./layout.module.css";
import s from "./topSong.module.css";

const WIDTH = 200;
const HEIGHT = 100;

/**
 * The last round number of plays that the song reached in this period. The
 * number counts all plays since the first one, not only those of the period.
 */
export function describeMilestone(
  { milestones, plays, playsEver }: SlideOf<"topSong">,
  { start, end, timezone }: Pick<Recap, "start" | "end" | "timezone">,
) {
  const reached = milestones.findLast(
    ({ count, at }) => count > 10 && at >= start && at < end,
  );
  if (!reached) {
    return undefined;
  }
  const what =
    plays === playsEver ? "Play number" : "Counted over all years, play number";
  return `${what} ${formatCount(reached.count)} came on ${formatDate(reached.at, timezone, "full")}.`;
}

export const topSong: SlideDefinition<"topSong"> = {
  seconds: 12,
  world: "ember",
  chrome: { bottom: "var(--ground)" },
  artwork: { images: (slide) => slide.track.images, mood: "vivid" },
  title: ({ track, plays }, { period }) =>
    `Your song ${inPeriod(period)}: ${track.name}, played ${times(plays)}`,
  explain: (slide, { period, timezone }) => ({
    text: "The line adds up the plays of the song, step by step. The versions of a song on singles, albums and new editions count together. Remixes and live versions are songs of their own.",
    rows: [
      [`Plays ${inPeriod(period)}`, formatCount(slide.plays)],
      ["Listening time", formatListening(slide.ms)],
      ...slide.milestones.map(({ count, at }): [string, string] => [
        count === 1 ? "First known play" : `Play number ${formatCount(count)}`,
        formatDate(at, timezone, "full"),
      ]),
      ["All plays since then", formatCount(slide.playsEver)],
    ],
  }),
  View: function TopSong({ slide, recap }) {
    const still = useStill();
    const { track, curve } = slide;
    let sum = 0;
    const points = [
      { x: 0, y: HEIGHT },
      ...curve.map(({ plays }, index) => {
        sum += plays;
        return {
          x: ((index + 1) / curve.length) * WIDTH,
          y: HEIGHT - (sum / slide.plays) * HEIGHT,
        };
      }),
    ];
    const line = points.map(({ x, y }) => `${x} ${y}`).join("L");
    const strongest = curve.reduce((a, b) => (b.plays > a.plays ? b : a));
    const milestone = describeMilestone(slide, recap);
    return (
      <div className={s.root}>
        <div className={s.head}>
          <Rise y={-30} rotate={-8} className={s.cover}>
            <Cover images={track.images} name={track.name} />
          </Rise>
          <div>
            <Words
              as="h2"
              at={0.3}
              text={track.name}
              fit={{ width: 88, height: 38, max: 19, min: 6 }}
            />
            <Rise at={0.8} className={s.artist}>
              {track.artist.name}
            </Rise>
          </div>
        </div>
        <Rise at={1.2} className={s.facts}>
          <strong>
            {recap.metric === "number"
              ? formatCount(slide.plays)
              : formatMinutes(slide.ms)}
          </strong>
          <span className={l.text}>
            {recap.metric === "number"
              ? "plays. "
              : `minutes, in ${formatPlural(slide.plays, "play")}. `}
            {slide.bestDay.plays > 1 &&
              `${formatDay(slide.bestDay.date, dayStyle(recap.kind))} was its best day, with ${formatCount(slide.bestDay.plays)}. `}
            {recap.kind !== "month" &&
              curve.filter(({ plays }) => plays > 0).length > 1 &&
              `${formatBucket(strongest.key)} was its strongest ${recap.kind === "all" ? "year" : "month"}.`}
            {milestone && ` ${milestone}`}
          </span>
        </Rise>
        <div className={s.chart} aria-hidden>
          <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none">
            <motion.path
              d={`M${line}L${WIDTH} ${HEIGHT}Z`}
              className={s.area}
              initial={still ? false : { clipPath: "inset(0 100% 0 0)" }}
              animate={{ clipPath: "inset(0 0% 0 0)" }}
              transition={{ duration: 3, delay: 1.4, ease: [0.5, 0, 0.3, 1] }}
            />
          </svg>
          <div className={s.scale}>
            <span>{formatBucket(curve[0]!.key, true)}</span>
            <span>{formatBucket(curve.at(-1)!.key, true)}</span>
          </div>
        </div>
      </div>
    );
  },
};
