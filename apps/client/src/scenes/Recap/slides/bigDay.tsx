import { motion } from "motion/react";

import {
  formatCount,
  formatDecimal,
  formatListening,
  formatPlural,
} from "../../../ui";
import {
  formatDay,
  formatDuration,
  formatShortHour,
  formatTime,
  inPeriod,
} from "../format";
import { Cover, EASE, Rise, useStill, Words } from "../story/kit";
import { SlideDefinition } from "./definition";

import s from "./bigDay.module.css";
import l from "./layout.module.css";

/** So much music fills a day. */
const LONG_DAY_MS = 6 * 3_600_000;
const TILTS = [-2.5, 1.8, -1.2, 2.6, -2, 1.4, -1.6, 2.2, -0.8];

export const bigDay: SlideDefinition<"bigDay"> = {
  seconds: 11,
  world: "cobalt",
  title: (slide, { period }) =>
    `Your biggest day ${inPeriod(period)} was ${formatDay(slide.date, "full")}`,
  explain: (slide) => ({
    text: "The day with the most listening time, from midnight to midnight. The slide only appears if that day has at least twice the time of a usual day with music. The covers are songs from morning to night, not all of them.",
    rows: [
      [formatDay(slide.date, "full"), formatListening(slide.ms)],
      ["Plays", formatCount(slide.plays)],
      ["A usual day (median)", formatListening(slide.medianMs)],
      [
        `Most of it: ${slide.artist.name}`,
        formatPlural(slide.artist.plays, "play"),
      ],
    ],
  }),
  View: function BigDay({ slide, recap }) {
    const still = useStill();
    const max = Math.max(...slide.hours);
    const factor = slide.ms / slide.medianMs;
    return (
      <div className={l.split}>
        <div className={l.head}>
          <div className={s.top}>
            <Rise y={-120} rotate={-14} className={s.sheet}>
              <span>
                {formatDay(
                  slide.date,
                  recap.kind === "all" ? "month" : "monthOnly",
                )}
              </span>
              <strong>{Number(slide.date.slice(8))}</strong>
              <span>{formatDay(slide.date, "weekday")}</span>
            </Rise>
            <Words
              as="h2"
              at={0.4}
              text={
                slide.ms >= LONG_DAY_MS
                  ? "The day that never got quiet"
                  : "The day with the most music"
              }
              fit={{ width: 48, height: 42, max: 11 }}
            />
          </div>
          <Rise at={1} className={l.text}>
            <strong>{formatDuration(slide.ms)}</strong> of music and{" "}
            {formatPlural(slide.plays, "play")},{" "}
            {factor < 10
              ? `${formatDecimal(factor)} times a usual day`
              : "far more than on any usual day"}
            . Most of it was {slide.artist.name}.
          </Rise>
        </div>
        <div className={s.figure}>
          <div className={s.covers}>
            {slide.moments.map((moment, index) => (
              <motion.figure
                key={index}
                initial={still ? false : { opacity: 0, scale: 1.5, rotate: 12 }}
                animate={{
                  opacity: 1,
                  scale: 1,
                  rotate: TILTS[index % TILTS.length],
                }}
                transition={{
                  duration: 0.45,
                  delay: 1.2 + index * 0.24,
                  ease: EASE,
                }}>
                <Cover images={moment.track.images} name={moment.track.name} />
                <figcaption>{formatTime(moment.at, recap.timezone)}</figcaption>
              </motion.figure>
            ))}
          </div>
          <div className={s.hours} aria-hidden>
            {slide.hours.map((ms, hour) => (
              <motion.i
                key={hour}
                style={{ height: `${Math.max(3, (ms / max) * 100)}%` }}
                initial={still ? false : { scaleY: 0 }}
                animate={{ scaleY: 1 }}
                transition={{
                  duration: 0.5,
                  delay: 1.2 + hour * 0.09,
                  ease: EASE,
                }}
              />
            ))}
          </div>
          <div className={s.scale} aria-hidden>
            {[0, 6, 12, 18, 24].map((hour) => (
              <span key={hour}>{formatShortHour(hour)}</span>
            ))}
          </div>
        </div>
      </div>
    );
  },
};
