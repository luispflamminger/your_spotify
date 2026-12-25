import clsx from "clsx";
import { motion, MotionValue, useTransform } from "motion/react";
import { CSSProperties } from "react";

import { getWeekdays } from "../../../services/locale";
import { formatListening, formatShare } from "../../../ui";
import {
  formatHour,
  formatShortHour,
  inPeriod,
  nameOfWeekday,
} from "../format";
import { EASE, Rise, useProgress, useStill, Words } from "../story/kit";
import { SlideDefinition } from "./definition";

import s from "./clock.module.css";
import l from "./layout.module.css";

const INNER = 34;
const OUTER = 92;
const ANCHORS: Record<number, "start" | "end"> = { 6: "end", 18: "start" };

const daytime = (hour: number) =>
  hour < 5 || hour >= 23
    ? "The night is yours"
    : hour < 10
      ? "You start early"
      : hour < 15
        ? "Music over midday"
        : hour < 18
          ? "The afternoon is loudest"
          : "The evening is loudest";

function Ray({
  hour,
  length,
  peak,
  sweep,
}: {
  hour: number;
  /** From 0 to 1. */
  length: number;
  peak: boolean;
  sweep: MotionValue<number>;
}) {
  // A ray grows when the hand passes it.
  const start = hour / 24;
  const radius = useTransform(
    sweep,
    [start, Math.min(1, start + 0.07)],
    [INNER, INNER + 2 + (OUTER - INNER - 2) * length],
  );
  const angle = ((hour + 0.5) / 24) * 2 * Math.PI;
  const [x, y] = [Math.sin(angle), -Math.cos(angle)];
  return (
    <motion.line
      x1={x * INNER}
      y1={y * INNER}
      x2={useTransform(radius, (r) => x * r)}
      y2={useTransform(radius, (r) => y * r)}
      className={peak ? s.peak : s.ray}
    />
  );
}

export const clock: SlideDefinition<"clock"> = {
  seconds: 9,
  world: "moss",
  title: ({ peakHour }) =>
    `You listen most between ${formatHour(peakHour)} and ${formatHour(peakHour + 3)}`,
  explain: (slide) => ({
    text: "Listening time by hour of the day. A song that goes over a full hour counts for both hours. The highlighted part is the three hours in a row with the most music.",
    rows: [
      [
        `${formatHour(slide.peakHour)} to ${formatHour(slide.peakHour + 3)}`,
        formatShare(slide.peakShare),
      ],
      ...getWeekdays().map((day): [string, string] => [
        nameOfWeekday(day),
        formatListening(slide.weekdays[day]!),
      ]),
    ],
  }),
  View: function Clock({ slide, recap }) {
    const still = useStill();
    const sweep = useProgress(2.8, 0.6, true);
    const { hours, peakHour, weekdays } = slide;
    const max = Math.max(...hours);
    const maxDay = Math.max(...weekdays);
    const names = weekdays.map((_, day) => nameOfWeekday(day, "short"));
    return (
      <div className={l.split}>
        <div className={l.head}>
          <Words
            as="h2"
            text={daytime(peakHour + 1)}
            fit={{ width: 88, height: 30, max: 14 }}
          />
          <Rise at={0.7} className={l.text}>
            {formatShare(slide.peakShare)} of your music{" "}
            {inPeriod(recap.period)} played between {formatHour(peakHour)} and{" "}
            {formatHour(peakHour + 3)}.
          </Rise>
        </div>
        <div className={s.figure}>
          <svg viewBox="-104 -104 208 208" className={s.dial} aria-hidden>
            {[0.33, 0.66, 1].map((part) => (
              <circle
                key={part}
                r={INNER + (OUTER - INNER) * part}
                className={s.ring}
              />
            ))}
            {hours.map((ms, hour) => (
              <Ray
                key={hour}
                hour={hour}
                length={ms / max}
                peak={(hour - peakHour + 24) % 24 < 3}
                sweep={sweep}
              />
            ))}
            {[0, 6, 12, 18].map((hour) => {
              const angle = (hour / 24) * 2 * Math.PI;
              const label = formatShortHour(hour);
              return (
                <text
                  key={hour}
                  // 6 and 18 o'clock begin and end at the ring: "6 AM" is long.
                  x={Math.sin(angle) * 29}
                  y={-Math.cos(angle) * 24}
                  textAnchor={ANCHORS[hour] ?? "middle"}
                  className={clsx(s.hour, { [s.long!]: label.length > 2 })}>
                  {label}
                </text>
              );
            })}
            <motion.line
              y2={-INNER + 3}
              y1={-7}
              className={s.hand}
              style={{
                originX: "0px",
                originY: "0px",
                transformBox: "view-box",
                rotate: useTransform(sweep, [0, 1], [0, 360]),
                // At midnight it would stand on the hour.
                opacity: useTransform(sweep, [0, 0.05, 0.95, 1], [0, 1, 1, 0]),
              }}
            />
          </svg>
          <div
            className={clsx(s.week, {
              [s.small!]: names.some((name) => name.length > 5),
            })}>
            {getWeekdays().map((day, index) => {
              const ms = weekdays[day]!;
              return (
                <div key={day}>
                  <span className={s.track}>
                    <motion.i
                      style={
                        {
                          "--share": `${(ms / maxDay) * 100}%`,
                        } as CSSProperties
                      }
                      className={ms === maxDay ? s.best : undefined}
                      initial={still ? false : { scale: 0 }}
                      animate={{ scale: 1 }}
                      transition={{
                        duration: 0.6,
                        delay: 2.9 + index * 0.07,
                        ease: EASE,
                      }}
                    />
                  </span>
                  {names[day]}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  },
};
