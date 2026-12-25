import { motion } from "motion/react";

import { formatCount, formatShare } from "../../../ui";
import {
  formatDuration,
  formatMinutes,
  inPeriod,
  periodTitle,
} from "../format";
import { fitText } from "../story/fitText";
import { Count, EASE, Rise, units, useStill } from "../story/kit";
import { SlideDefinition } from "./definition";

import l from "./layout.module.css";
import s from "./minutes.module.css";

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
const MINUTE_MS = 60_000;
const MAX_BLOCKS = 366;

/** Blocks that are small enough to be many, but not too many. */
const blockSize = (ms: number) =>
  ms / MINUTE_MS <= MAX_BLOCKS
    ? { ms: MINUTE_MS, name: "minute" }
    : ms / HOUR_MS <= MAX_BLOCKS
      ? { ms: HOUR_MS, name: "hour" }
      : { ms: DAY_MS, name: "day" };

/** Two times that are closer are about the same. */
const MIN_DIFFERENCE = 0.05;

export const minutes: SlideDefinition<"minutes"> = {
  seconds: 8,
  world: "ember",
  title: ({ ms }, { period }) =>
    `You listened for ${formatMinutes(ms)} minutes ${inPeriod(period)}`,
  explain: (slide, { running }) => ({
    text:
      slide.measured > 0.99
        ? "The time that each song really played, added up. Plays below 30 seconds do not count."
        : "All plays of at least 30 seconds, added up. Where Spotify did not say how long a song really played, the whole length of the song counts, so the total is a little too high.",
    rows: [
      ["Minutes", formatMinutes(slide.ms)],
      ["Plays", formatCount(slide.plays)],
      ["Different songs", formatCount(slide.songs)],
      ["Different artists", formatCount(slide.artists)],
      ["Measured exactly", formatShare(slide.measured)],
      ...(slide.previous
        ? ([
            [
              `Minutes in ${periodTitle(slide.previous.period)}${running ? ", same days" : ""}`,
              formatMinutes(slide.previous.ms),
            ],
          ] as [string, string][])
        : []),
    ],
  }),
  View: function Minutes({ slide, recap }) {
    const still = useStill();
    const { ms, previous } = slide;
    const number = formatMinutes(ms);
    const block = blockSize(ms);
    const blocks = Math.ceil(ms / block.ms);
    const difference = previous && ms - previous.ms;
    return (
      <div className={s.root}>
        <Rise className={l.text}>
          Music played for you {inPeriod(recap.period)}.{" "}
          {recap.running && recap.kind !== "all" && "So far, that is."}
        </Rise>
        <p
          className={s.number}
          style={{
            fontSize: units(
              fitText(number, { width: 97, height: 60, max: 50, min: 14 }),
            ),
          }}>
          <Count value={ms} format={formatMinutes} at={0.3} seconds={2.1} />
        </p>
        <Rise at={0.5} className={s.unit}>
          minutes
        </Rise>
        <div className={s.rest}>
          <Rise at={2.3} className={l.text}>
            <strong>{formatDuration(ms)}</strong> without a break
            {ms > DAY_MS && ", if you had never slept"}.
            {difference !== undefined &&
              Math.abs(difference) >
                Math.max(MIN_DIFFERENCE * previous!.ms, 10 * MINUTE_MS) &&
              ` ${formatDuration(Math.abs(difference))} ${difference > 0 ? "more" : "less"} than ${recap.running ? "in the same part of" : "in"} ${periodTitle(previous!.period)}.`}
          </Rise>
          <div
            className={s.blocks}
            style={{ "--count": blocks } as React.CSSProperties}
            aria-hidden>
            {Array.from({ length: blocks }, (_, index) => {
              const part = Math.min(1, ms / block.ms - index);
              return (
                <motion.i
                  key={index}
                  initial={still ? false : { scale: 0 }}
                  animate={{ scale: 1 }}
                  transition={{
                    duration: 0.45,
                    delay: 0.4 + (index / blocks) * 1.9,
                    ease: EASE,
                  }}
                  style={
                    part < 1
                      ? {
                          background: `linear-gradient(to right, var(--type) ${part * 100}%, transparent 0)`,
                        }
                      : undefined
                  }
                />
              );
            })}
          </div>
          <Rise at={2.6} className={l.small}>
            One block is one {block.name} of music.
          </Rise>
        </div>
      </div>
    );
  },
};
