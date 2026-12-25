import clsx from "clsx";
import { motion } from "motion/react";

import { formatPlural, formatShare } from "../../../ui";
import { formatDay, formatHour, inPeriod } from "../format";
import { Cover, EASE, Rise, useStill, Words } from "../story/kit";
import { SlideDefinition } from "./definition";

import l from "./layout.module.css";
import s from "./standingDate.module.css";

const WEEK = 7 * 86_400_000;
// 1 January 2024 was a Monday.
const weekdayName = (weekday: number) =>
  formatDay(`2024-01-0${weekday + 1}`, "weekday");

/** The Monday of a day as a number of weeks. */
const weekOf = (day: string) =>
  Math.floor((Date.parse(day) / 86_400_000 + 3) / 7);

export const standingDate: SlideDefinition<"standingDate"> = {
  seconds: 9,
  world: "mint",
  title: ({ artist, weekday, hour }) =>
    `${weekdayName(weekday)}s at ${formatHour(hour)} belonged to ${artist.name}`,
  explain: ({ artist, dates, totalWeeks, weekday, hour }) => ({
    text: "The hour of the week in which the same artist played in the most different weeks.",
    rows: [
      [
        "Hour",
        `${weekdayName(weekday)}, ${formatHour(hour)} to ${formatHour(hour + 1)}`,
      ],
      ["Artist", artist.name],
      ["Weeks together", `${dates.length} of ${totalWeeks}`],
      ["Share", formatShare(dates.length / totalWeeks)],
      ["First time", formatDay(dates[0]!, "full")],
      ["Last time", formatDay(dates.at(-1)!, "full")],
    ],
  }),
  View: function StandingDate({ slide, recap }) {
    const still = useStill();
    const { artist, dates } = slide;
    const day = weekdayName(slide.weekday);
    const kept = new Set(dates.map(weekOf));
    const first = Math.min(weekOf(recap.start.slice(0, 10)), ...kept);
    const last = Math.max(
      weekOf(
        new Date(Date.parse(recap.end) - WEEK / 7).toISOString().slice(0, 10),
      ),
      ...kept,
    );
    const weeks = Array.from(
      { length: last - first + 1 },
      (_, index) => first + index,
    );
    let punched = 0;
    return (
      <div className={l.split}>
        <div className={l.head}>
          <Words
            as="h2"
            text={`${day}s at ${formatHour(slide.hour)}`}
            fit={{ width: 82, height: 34, max: 18 }}
          />
          <Rise at={0.6} className={l.text}>
            You and <strong>{artist.name}</strong> had a standing date:{" "}
            {formatPlural(dates.length, "week")} {inPeriod(recap.period)}, same
            day, same hour.
          </Rise>
        </div>
        <motion.div
          className={s.card}
          initial={still ? false : { y: "110%", rotate: 8 }}
          animate={{ y: "0%", rotate: -2 }}
          transition={{ duration: 0.9, delay: 0.5, ease: EASE }}>
          <div className={s.top}>
            <Cover images={artist.images} name={artist.name} round />
            <p>
              <strong>{artist.name}</strong>
              Every {day}, {formatHour(slide.hour)}
            </p>
          </div>
          <div
            className={clsx(s.weeks, { [s.many!]: weeks.length > 60 })}
            aria-hidden>
            {weeks.map((week) => {
              const isKept = kept.has(week);
              punched += isKept ? 1 : 0;
              return (
                <span key={week}>
                  {isKept && (
                    <motion.i
                      initial={still ? false : { scale: 0 }}
                      animate={{ scale: 1 }}
                      transition={{
                        duration: 0.2,
                        delay: 1.4 + (punched / dates.length) * 3,
                        ease: EASE,
                      }}
                    />
                  )}
                </span>
              );
            })}
          </div>
          <p className={s.note}>
            One field per week, {formatPlural(dates.length, "date")} kept
          </p>
        </motion.div>
      </div>
    );
  },
};
