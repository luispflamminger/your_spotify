import { motion } from "motion/react";

import { directionOf } from "../../../services/bidi";
import { formatCount, formatPlural } from "../../../ui";
import { formatDate, periodTitle, times } from "../format";
import { Count, Cover, EASE, Rise, useStill, Words } from "../story/kit";
import { SlideDefinition } from "./definition";

import s from "./comeback.module.css";
import l from "./layout.module.css";

/** "3 years", "7 months": nobody counts 1,143 days. */
function gapText(days: number) {
  const years = days / 365.25;
  if (years >= 2) {
    return `${Math.floor(years)} years`;
  }
  return years >= 1 ? "more than a year" : `${Math.floor(days / 30.44)} months`;
}

export const comeback: SlideDefinition<"comeback"> = {
  seconds: 10,
  world: "moss",
  title: ({ artist, gapDays }) =>
    `${artist.name} came back after ${gapText(gapDays)}`,
  explain: (slide, { period, timezone }) => ({
    text: "We look for artists you liked, did not play for at least 180 days, and then played a lot again. The longer the pause and the stronger the return, the higher the rank.",
    rows: [
      ["Last play before", formatDate(slide.lastAt, timezone, "full")],
      ["Return", formatDate(slide.returnedAt, timezone, "full")],
      ["Days apart", formatCount(slide.gapDays)],
      ["Plays before the pause", formatCount(slide.playsBefore)],
      [`Plays after it, ${periodTitle(period)}`, formatCount(slide.playsAfter)],
    ],
  }),
  View: function Comeback({ slide, recap }) {
    const still = useStill();
    const { artist } = slide;
    const day = (at: string) => formatDate(at, recap.timezone, "full");
    return (
      <div className={l.split}>
        <div className={l.head}>
          <Words
            as="h2"
            at={0.2}
            text={`${artist.name} came back`}
            fit={{ width: 88, height: 42, max: 17, min: 7 }}
          />
          <Rise at={2.6} className={l.text}>
            After {gapText(slide.gapDays)} of silence,{" "}
            <strong>{slide.track.name}</strong> brought {artist.name} back.{" "}
            {formatPlural(slide.playsAfter, "play")} followed.
          </Rise>
        </div>
        <div className={s.figure}>
          <div className={s.photo}>
            <Cover images={artist.images} name={artist.name} />
            {/* The dust of the silent time is wiped away. */}
            {!still && (
              <motion.div
                className={s.dust}
                initial={{
                  clipPath: "polygon(0 0, 130% 0, 100% 100%, 0 100%)",
                }}
                animate={{ clipPath: "polygon(0 0, 0% 0, -30% 100%, 0 100%)" }}
                transition={{
                  duration: 1.4,
                  delay: 1.3,
                  ease: [0.7, 0, 0.2, 1],
                }}
              />
            )}
            <span dir={directionOf(artist.name)}>{artist.name}</span>
          </div>
          <div className={s.gap}>
            <motion.i
              initial={still ? false : { scaleX: 0 }}
              animate={{ scaleX: 1 }}
              transition={{ duration: 1.6, delay: 0.5, ease: EASE }}
            />
            <strong>
              <Count
                value={slide.gapDays}
                at={0.5}
                format={(value) => formatCount(Math.round(value))}
              />{" "}
              days
            </strong>
            <span>{day(slide.lastAt)}</span>
            <span>{day(slide.returnedAt)}</span>
          </div>
          <p className={l.small}>
            Played {times(slide.playsBefore)} before the pause.
          </p>
        </div>
      </div>
    );
  },
};
