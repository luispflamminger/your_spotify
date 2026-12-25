import { motion } from "motion/react";

import { formatCount, formatPlural } from "../../../ui";
import { formatDay } from "../format";
import { fitText } from "../story/fitText";
import { Count, EASE, Rise, units, useStill } from "../story/kit";
import { SlideDefinition } from "./definition";

import l from "./layout.module.css";
import s from "./streak.module.css";

const GROUP = 5;

/** Tally marks: four strokes and one across. */
function Tally({ count, at }: { count: number; at: number }) {
  const still = useStill();
  return (
    <svg viewBox="0 0 50 48" aria-hidden>
      {Array.from({ length: count }, (_, index) => (
        <motion.path
          key={index}
          d={
            index < GROUP - 1
              ? `M${8 + index * 11 + (index % 2)} 5L${7 + index * 11} 43`
              : "M1 34L49 13"
          }
          className={index < GROUP - 1 ? s.stroke : s.across}
          initial={still ? false : { pathLength: 0, opacity: 0 }}
          animate={{ pathLength: 1, opacity: 1 }}
          transition={{ duration: 0.18, delay: at + index * 0.05, ease: EASE }}
        />
      ))}
    </svg>
  );
}

export const streak: SlideDefinition<"streak"> = {
  seconds: 8,
  world: "butter",
  title: ({ days }) => `Music on ${formatCount(days)} days in a row`,
  explain: (slide) => ({
    text: "The most days in a row with at least one play. A day goes from midnight to midnight.",
    rows: [
      ["Days in a row", formatCount(slide.days)],
      ["First day", formatDay(slide.from, "full")],
      ["Last day", formatDay(slide.to, "full")],
      ...(slide.totalDays > slide.days
        ? ([
            ["With the days outside this time", formatCount(slide.totalDays)],
          ] as [string, string][])
        : []),
      ...(slide.artist
        ? ([
            [
              `${slide.artist.artist.name}, days in a row`,
              formatCount(slide.artist.days),
            ],
          ] as [string, string][])
        : []),
    ],
  }),
  View: function Streak({ slide }) {
    const { days, artist } = slide;
    const groups = Math.ceil(days / GROUP);
    const number = formatCount(days);
    // All marks appear in about three seconds, whatever their number.
    const pace = Math.min(0.28, 3 / groups);
    return (
      <div className={l.split}>
        <div className={l.head}>
          <div className={s.title}>
            <span
              style={{
                fontSize: units(
                  fitText(number, { width: 42, height: 40, max: 40 }),
                ),
              }}>
              <Count value={days} format={formatCount} seconds={3} at={0.3} />
            </span>
            <strong>
              days
              <br />
              without
              <br />a gap
            </strong>
          </div>
          <Rise at={1} className={l.text}>
            From{" "}
            {formatDay(
              slide.from,
              slide.from.slice(0, 4) === slide.to.slice(0, 4) ? "date" : "full",
            )}{" "}
            to {formatDay(slide.to, "full")}, there was music every single day.
            {slide.totalDays > days &&
              ` In fact, the whole streak had ${formatCount(slide.totalDays)} days.`}
          </Rise>
          {artist && (
            <Rise at={3.4} className={l.text}>
              The most faithful part: <strong>{artist.artist.name}</strong>, on{" "}
              {formatPlural(artist.days, "day")} in a row.
            </Rise>
          )}
        </div>
        <div
          className={s.wall}
          style={{ "--groups": groups } as React.CSSProperties}>
          {Array.from({ length: groups }, (_, index) => (
            <Tally
              key={index}
              count={Math.min(GROUP, days - index * GROUP)}
              at={0.4 + index * pace}
            />
          ))}
        </div>
      </div>
    );
  },
};
