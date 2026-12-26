import { motion } from "motion/react";
import { useState } from "react";

import { formatDecimal, formatPlural, formatShare } from "../../../ui";
import { times } from "../format";
import { Count, EASE, Rise, useStage, Words } from "../story/kit";
import { SlideDefinition } from "./definition";

import s from "./earAge.module.css";
import l from "./layout.module.css";

const YOUNGEST = 14;
const OLDEST = 99;

export const earAge: SlideDefinition<"earAge"> = {
  seconds: 6,
  world: "butter",
  question: true,
  title: () => "How old are your ears?",
  explain: ({ window, birthYear, age, medianYear, coverage }) => ({
    text: "A game, not a measurement. People often keep the music of their late teens. So we look for the five release years that you play far more than expected, and assume that you were between 16 and 21 then. New editions of old albums count with the year of the new edition.",
    rows: [
      ["The five years", `${window.from} to ${window.to}`],
      ["Part of your plays", formatShare(window.share)],
      ["Compared with our expectation", `${formatDecimal(window.ratio)}×`],
      ["Birth year of your ears", String(birthYear)],
      ["Age", String(age)],
      ["Half of the plays are from this year or later", String(medianYear)],
      ["Plays with a known release year", formatShare(coverage)],
    ],
  }),
  View: function EarAge({ slide }) {
    const { answers, answer, still } = useStage();
    const [guess, setGuess] = useState(30);
    const { years, window, oldest } = slide;
    const answered = Boolean(answers.earAge);
    const from = Math.min(years[0]!.year, window.from);
    const to = years.at(-1)!.year;
    const max = Math.max(...years.map(({ share }) => share));
    const position = (year: number) =>
      ((year - from + 0.5) / (to - from + 1)) * 100;
    const labels = Array.from(
      { length: Math.floor(to / 10) - Math.ceil(from / 10) + 1 },
      (_, index) => (Math.ceil(from / 10) + index) * 10,
    );
    const difference = Number(answers.earAge) - slide.age;
    return (
      <div className={l.split}>
        <div className={l.head}>
          {!answered ? (
            <>
              <Words
                as="h2"
                text="How old are your ears?"
                fit={{ width: 88, height: 34, max: 17 }}
              />
              <Rise at={0.5} className={l.text}>
                The years your music comes from tell an age. Take a guess first.
              </Rise>
              <Rise at={0.9} className={s.guess}>
                <output>{guess}</output>
                <input
                  type="range"
                  aria-label="Your guess in years"
                  min={YOUNGEST}
                  max={OLDEST}
                  value={guess}
                  onChange={(event) => setGuess(Number(event.target.value))}
                />
                <button
                  type="button"
                  onClick={() => answer("earAge", String(guess))}>
                  Tune in
                </button>
              </Rise>
            </>
          ) : (
            <>
              <Rise className={l.text}>Your ears are</Rise>
              <Rise at={0.2} className={s.age}>
                <Count
                  value={slide.age}
                  seconds={2.4}
                  format={(value) => String(Math.round(value))}
                />
              </Rise>
              <Rise at={2.2} className={l.text}>
                {difference === 0
                  ? "Exactly your guess. "
                  : `${formatPlural(Math.abs(difference), "year")} ${difference > 0 ? "younger" : "older"} than your guess. `}
                Nothing pulls you back like the music from {window.from} to{" "}
                {window.to}.
              </Rise>
            </>
          )}
        </div>
        <div className={s.radio}>
          <div className={s.dial} aria-hidden>
            <div className={s.bars}>
              {years.map(({ year, share }) => (
                <motion.i
                  key={year}
                  data-inside={
                    answered && year >= window.from && year <= window.to
                      ? ""
                      : undefined
                  }
                  style={{
                    left: `${position(year)}%`,
                    width: `${70 / (to - from + 1)}%`,
                    height: `${3 + 97 * Math.sqrt(share / max)}%`,
                  }}
                  initial={still ? false : { scaleY: 0 }}
                  // Before the guess, the dial only shows that there is a signal.
                  animate={{ scaleY: answered ? 1 : 0.12 }}
                  transition={{
                    duration: 0.8,
                    delay: answered ? 0.4 + position(year) * 0.012 : 0.6,
                    ease: EASE,
                  }}
                />
              ))}
              <motion.b
                className={s.needle}
                initial={still ? false : { left: "0%" }}
                animate={{
                  left: `${answered ? position((window.from + window.to) / 2) : 100}%`,
                }}
                transition={{
                  duration: answered ? 2.4 : 5,
                  ease: answered ? EASE : "easeInOut",
                }}
              />
            </div>
            <div className={s.scale}>
              {labels
                .filter((year) => labels.length < 8 || year % 20 === 0)
                .map((year) => (
                  <span key={year} style={{ left: `${position(year)}%` }}>
                    {year}
                  </span>
                ))}
            </div>
          </div>
          {answered && oldest && (
            <Rise at={3} className={l.small}>
              Your oldest song: <strong>{oldest.track.name}</strong> by{" "}
              {oldest.track.artist.name}, from {oldest.year}, played{" "}
              {times(oldest.plays)}. Half of your plays are from{" "}
              {slide.medianYear} or later.
            </Rise>
          )}
        </div>
      </div>
    );
  },
};
