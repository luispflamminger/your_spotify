import clsx from "clsx";
import { motion } from "motion/react";

import { inPeriod } from "../format";
import { formatTrait, ROLE_TEXTS } from "../roles";
import { EASE, Rise, useStill, Words } from "../story/kit";
import { SlideDefinition } from "./definition";

import l from "./layout.module.css";
import s from "./role.module.css";

/** Length of a petal, from the score of the trait. */
const reach = (score: number) =>
  50 + 26 * Math.max(-1, Math.min(1.4, score / 1.4));

const petal = (length: number) => {
  const width = length * 0.19 + 5;
  return `M0 -12C${width} ${-length * 0.45} ${width} ${-length * 0.9} 0 ${-length}C${-width} ${-length * 0.9} ${-width} ${-length * 0.45} 0 -12Z`;
};

export const role: SlideDefinition<"role"> = {
  seconds: 11,
  world: "ember",
  title: ({ role: own }, { period }) =>
    `Your role ${inPeriod(period)}: ${ROLE_TEXTS[own].name}. ${ROLE_TEXTS[own].text}`,
  explain: ({ traits, ownReference }, { kind }) => ({
    text: `We measure twelve habits. Your role is the one that stands out most${
      ownReference
        ? `, mainly compared with your other ${kind === "month" ? "months" : "years"}`
        : ""
    }. The starting values are our own rough guess of what is normal, not data of other people.`,
    rows: traits.map((trait): [string, string] => [
      ROLE_TEXTS[trait.role].trait,
      `${formatTrait(trait)}, usually ${formatTrait({ role: trait.role, value: trait.usual })}`,
    ]),
  }),
  View: function RoleSlide({ slide, recap }) {
    const still = useStill();
    const text = ROLE_TEXTS[slide.role];
    // Always in the same order, so that emblems of two years are comparable.
    const petals = Object.keys(ROLE_TEXTS).flatMap((key, index) => {
      const trait = slide.traits.find((entry) => entry.role === key);
      return trait ? [{ ...trait, angle: index * 30 }] : [];
    });
    const own = petals.find((entry) => entry.role === slide.role)!;
    return (
      <div className={l.split}>
        <div className={l.head}>
          <Rise
            className={l.text}>{`Your role ${inPeriod(recap.period)}`}</Rise>
          <Words
            as="h2"
            at={1.6}
            text={text.name}
            fit={{ width: 88, height: 36, max: 19 }}
          />
          <Rise at={2.2} className={l.text}>
            {text.text}
          </Rise>
        </div>
        <div className={s.figure}>
          <motion.svg
            viewBox="-100 -100 200 200"
            className={s.emblem}
            aria-hidden
            // The petal of the role stands on top at the end.
            initial={still ? false : { rotate: -own.angle - 150 }}
            animate={{ rotate: -own.angle }}
            transition={{ duration: 2.4, ease: EASE }}>
            <circle r="97" className={s.disc} />
            {petals.map((entry, index) => (
              <g key={entry.role} transform={`rotate(${entry.angle})`}>
                <motion.path
                  d={petal(entry.role === slide.role ? 91 : reach(entry.score))}
                  className={clsx(s.petal, {
                    [s.own!]: entry.role === slide.role,
                  })}
                  initial={still ? false : { scale: 0 }}
                  animate={{ scale: 1 }}
                  transition={{
                    duration: 0.9,
                    delay: 0.2 + index * 0.06,
                    ease: EASE,
                  }}
                />
              </g>
            ))}
            <circle r="8" className={s.center} />
          </motion.svg>
          <dl className={s.traits}>
            {slide.traits.slice(0, 2).map((trait, index) => (
              <Rise key={trait.role} at={2.8 + index * 0.3}>
                <dd>{formatTrait(trait)}</dd>
                <dt>
                  {ROLE_TEXTS[trait.role].trait}
                  <span>
                    usually{" "}
                    {formatTrait({ role: trait.role, value: trait.usual })}
                  </span>
                </dt>
              </Rise>
            ))}
          </dl>
        </div>
      </div>
    );
  },
};
