import clsx from "clsx";
import { motion } from "motion/react";

import { directionOf } from "../../../services/bidi";
import { formatListening, formatPlural } from "../../../ui";
import { formatMinutes } from "../format";
import { ROLE_TEXTS } from "../roles";
import { EASE, Rise, useStill, Words } from "../story/kit";
import { SlideDefinition } from "./definition";

import l from "./layout.module.css";
import s from "./years.module.css";

const COLORS = ["#ffc24a", "#ff8e7a", "#bce7cd", "#7fc4ff", "#ffb5c4"];
const CORE = 9;
const RADIUS = 98;

/** A ring that is not a perfect circle, like in a real tree. */
function ring(radius: number) {
  const points = Array.from({ length: 48 }, (_, index) => {
    const angle = (index / 48) * 2 * Math.PI;
    const wobble =
      1 + 0.022 * Math.sin(angle * 3 + 1) + 0.014 * Math.sin(angle * 5);
    return [
      Math.cos(angle) * radius * wobble,
      Math.sin(angle) * radius * wobble,
    ].map((value) => value.toFixed(2));
  });
  return `M${points.map((point) => point.join(" ")).join("L")}Z`;
}

export const years: SlideDefinition<"years"> = {
  seconds: 12,
  world: "moss",
  title: ({ years: list }) => `Your ${list.length} years, ring by ring`,
  explain: ({ years: list }) => ({
    text: "One ring for each year with enough plays, the oldest in the middle. The wider the ring, the more listening time. The role is what made the year different from your others.",
    rows: list.map((year): [string, string] => [
      `${year.year}${year.running ? " (so far)" : ""}: ${year.topArtist.name}`,
      `${formatListening(year.ms)}, ${formatPlural(year.plays, "play")}, ${ROLE_TEXTS[year.role].name}`,
    ]),
  }),
  View: function Years({ slide }) {
    const still = useStill();
    const list = slide.years;
    const total = list.reduce((sum, { ms }) => sum + ms, 0);
    const longest = list.reduce((a, b) => (b.ms > a.ms ? b : a));
    // Each ring has a visible width, also in a quiet year.
    const smallest = 2.4;
    const space = RADIUS - CORE - smallest * list.length;
    let radius = CORE;
    const rings = list.map((year, index) => {
      radius += smallest + (year.ms / total) * space;
      return { ...year, radius, color: COLORS[index % COLORS.length]! };
    });
    return (
      <div className={clsx(l.split, s.root)}>
        <div className={l.head}>
          <Words
            as="h2"
            text={`${list.length} years, ring by ring`}
            fit={{ width: 88, height: 27, max: 13 }}
          />
          <Rise at={0.6} className={l.text}>
            The strongest was {longest.year}, with {formatMinutes(longest.ms)}{" "}
            minutes.
          </Rise>
        </div>
        <div className={s.figure}>
          <svg viewBox="-104 -104 208 208" className={s.tree} aria-hidden>
            {[...rings].reverse().map((year, index) => (
              <motion.path
                key={year.year}
                d={ring(year.radius)}
                fill={year.color}
                className={s.ring}
                initial={still ? false : { scale: 0 }}
                animate={{ scale: 1 }}
                transition={{
                  duration: 1.1,
                  delay: 0.4 + (list.length - 1 - index) * 0.28,
                  ease: EASE,
                }}
              />
            ))}
            <circle r={CORE - 2} className={s.core} />
          </svg>
          <ol className={s.legend}>
            {[...rings].reverse().map((year, index) => (
              <li key={year.year}>
                <Rise at={0.6 + (list.length - 1 - index) * 0.28}>
                  <i style={{ background: year.color }} aria-hidden />
                  <b>{year.year}</b>
                  <span dir={directionOf(year.topArtist.name)}>
                    {year.topArtist.name}
                  </span>
                  <em>{ROLE_TEXTS[year.role].name}</em>
                </Rise>
              </li>
            ))}
          </ol>
        </div>
      </div>
    );
  },
};
