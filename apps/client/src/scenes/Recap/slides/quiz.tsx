import clsx from "clsx";

import { directionOf } from "../../../services/bidi";
import { formatPlural } from "../../../ui";
import { inPeriod } from "../format";
import { Cover, Rise, useStage, Words } from "../story/kit";
import { SlideDefinition } from "./definition";

import l from "./layout.module.css";
import s from "./quiz.module.css";

const SHOW = "show";
/** Under a cover, there is no place for more letters. */
const LONG_TITLE = 34;

export const quiz: SlideDefinition<"quiz"> = {
  seconds: 4,
  world: "night",
  question: true,
  title: (_, { period }) =>
    `Which song was your number one ${inPeriod(period)}?`,
  explain: ({ options }) => ({
    text: "These are your first four songs, sorted by name. The versions of a song on singles and albums count as one song.",
    rows: options.map((option): [string, string] => [
      option.name,
      option.artist.name,
    ]),
  }),
  View: function Quiz({ slide, recap }) {
    const { answers, answer } = useStage();
    const chosen = answers.quiz;
    const isLong = slide.options.some(({ name }) => name.length > LONG_TITLE);
    const right = slide.options.find((option) => option.id === slide.answer)!;
    return (
      <div className={l.split}>
        <div className={l.head}>
          <Words
            key={chosen ? "answer" : "question"}
            as="h2"
            text={
              !chosen
                ? "Which one was your number one?"
                : chosen === slide.answer
                  ? "You know yourself"
                  : chosen === SHOW
                    ? "It was this one"
                    : "Close, but no"
            }
            fit={{ width: 88, height: 34, max: 15 }}
          />
          <div className={l.text} aria-live="polite">
            {chosen ? (
              <Rise key="answer">
                <strong>{right.name}</strong> by {right.artist.name} played{" "}
                {formatPlural(slide.plays, "time")} {inPeriod(recap.period)}.
              </Rise>
            ) : (
              <Rise key="question" at={0.6}>
                All four were close to the top. Only one was there.
              </Rise>
            )}
          </div>
          {!chosen && (
            <Rise at={1.4}>
              <button
                type="button"
                className={s.show}
                onClick={() => answer("quiz", SHOW)}>
                Show me
              </button>
            </Rise>
          )}
        </div>
        <div className={clsx(s.options, { [s.long!]: isLong })}>
          {slide.options.map((option, index) => (
            <Rise key={option.id} at={0.7 + index * 0.12} y={40}>
              <button
                type="button"
                disabled={Boolean(chosen)}
                className={clsx(s.option, {
                  [s.right!]: chosen && option.id === slide.answer,
                  [s.wrong!]: chosen && option.id !== slide.answer,
                })}
                onClick={() => answer("quiz", option.id)}>
                <Cover images={option.images} name={option.name} />
                <strong dir={directionOf(option.name)}>{option.name}</strong>
                <span dir={directionOf(option.artist.name)}>
                  {option.artist.name}
                </span>
              </button>
            </Rise>
          ))}
        </div>
      </div>
    );
  },
};
