import { motion, useTransform } from "motion/react";

import { formatCount } from "../../../ui";
import {
  dayStyle,
  formatDate,
  formatTime,
  inPeriod,
  periodTitle,
} from "../format";
import { Cover, EASE, Rise, useProgress, useStill, Words } from "../story/kit";
import { SlideDefinition } from "./definition";

import l from "./layout.module.css";
import s from "./opening.module.css";

const GROOVES = [96, 90, 84, 78, 72, 66, 60, 54];

export const opening: SlideDefinition<"opening"> = {
  seconds: 9,
  world: "night",
  artwork: { images: (slide) => slide.track.images, mood: "deep" },
  title: ({ track }, { period }) =>
    `The first song ${inPeriod(period)} was ${track.name} by ${track.artist.name}`,
  explain: (slide, { period, timezone }) => ({
    text: "The first song that you played for at least 30 seconds after the period began.",
    rows: [
      ["First play", formatDate(slide.at, timezone, "full")],
      ["Time", formatTime(slide.at, timezone)],
      ...(slide.firstHeardAt
        ? ([
            [
              "First heard ever",
              formatDate(slide.firstHeardAt, timezone, "full"),
            ],
          ] as [string, string][])
        : []),
      [`Plays ${inPeriod(period)}`, formatCount(slide.plays)],
    ],
  }),
  View: function Opening({ slide, recap }) {
    const { track } = slide;
    const still = useStill();
    const spin = useProgress(9, 0, true);
    const rotate = useTransform(spin, [0, 1], [-140, 20]);
    return (
      <div className={s.root}>
        <motion.div
          className={s.record}
          initial={still ? false : { scale: 0.05, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: 1.5, delay: 0.9, ease: EASE }}>
          <motion.div style={{ rotate }}>
            <svg viewBox="-100 -100 200 200" aria-hidden>
              <circle r="100" className={s.vinyl} />
              {GROOVES.map((radius) => (
                <circle key={radius} r={radius} className={s.groove} />
              ))}
              <path
                d="M0 0L-32 -95A100 100 0 0 1 -2 -100Z"
                className={s.gleam}
              />
              <path d="M0 0L32 95A100 100 0 0 1 2 100Z" className={s.gleam} />
            </svg>
            <Cover
              images={track.images}
              name={track.name}
              round
              className={s.label}
            />
            <span className={s.hole} />
          </motion.div>
        </motion.div>
        <motion.svg
          className={s.arm}
          viewBox="0 0 60 200"
          aria-hidden
          initial={still ? false : { rotate: -34 }}
          animate={{ rotate: 0 }}
          transition={{ duration: 1.1, ease: [0.6, 0, 0.3, 1] }}>
          <circle cx="44" cy="16" r="13" />
          <path d="M44 16V120L22 172" />
          <rect x="12" y="166" width="15" height="24" rx="3" />
        </motion.svg>
        <div className={s.words}>
          <Rise at={0.2} className={l.text}>
            {recap.kind === "all"
              ? "It all"
              : `Your ${recap.kind} in music, ${periodTitle(recap.period)},`}{" "}
            began on{" "}
            {formatDate(slide.at, recap.timezone, dayStyle(recap.kind))} at{" "}
            {formatTime(slide.at, recap.timezone)}.
          </Rise>
          <Words
            as="h2"
            at={1.3}
            text={track.name}
            fit={{ width: 88, height: 42, max: 21, min: 7 }}
          />
          <Rise at={1.8} className={s.artist}>
            {track.artist.name}
          </Rise>
          <Rise at={3} className={l.small}>
            {slide.firstHeardAt && slide.firstHeardAt !== slide.at
              ? `You first heard it on ${formatDate(slide.firstHeardAt, recap.timezone, "full")}.`
              : slide.plays > 1
                ? `The first of ${formatCount(slide.plays)} plays.`
                : `It played only once ${inPeriod(recap.period)}.`}
          </Rise>
        </div>
      </div>
    );
  },
};
