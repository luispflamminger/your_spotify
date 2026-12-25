import { motion } from "motion/react";

import { directionOf } from "../../../services/bidi";
import {
  formatCount,
  formatListening,
  formatPlural,
  formatShare,
} from "../../../ui";
import { formatBucket, inPeriod, periodTitle } from "../format";
import { fitText } from "../story/fitText";
import { Cover, EASE, Rise, units, useStill } from "../story/kit";
import { SlideDefinition } from "./definition";

import s from "./topArtists.module.css";

export const topArtists: SlideDefinition<"topArtists"> = {
  seconds: 12,
  world: "paper",
  title: ({ artists }, { period }) =>
    `Your artists ${inPeriod(period)}, with ${artists[0]!.artist.name} on top`,
  explain: ({ artists }) => ({
    text: "Each play counts for the first artist of the song. Your settings decide whether plays or listening time make the order. The percentage is the part of all your music.",
    rows: artists.map(
      ({ artist, plays, ms, share, rank }): [string, string] => [
        `${rank}. ${artist.name}`,
        `${formatCount(plays)}×, ${formatListening(ms)}, ${formatShare(share)}`,
      ],
    ),
  }),
  View: function TopArtists({ slide, recap }) {
    const still = useStill();
    return (
      <div className={s.root}>
        <Rise className={s.date}>
          <span>Live in your ears</span>
          <span>{periodTitle(recap.period)}</span>
        </Rise>
        <ol className={s.bill}>
          {slide.artists.map((entry, index) => {
            const { name, images } = entry.artist;
            const direction = directionOf(name);
            // Each name fills the width, like on a concert poster.
            const size = fitText(name, {
              width: index === 0 ? 86 : 70,
              height: index === 0 ? 40 : 17,
              max: [26, 15, 13, 11.5, 10][index]!,
              min: 5,
              lineHeight: direction && 1.3,
            });
            return (
              <motion.li
                key={entry.artist.id}
                initial={still ? false : { opacity: 0, scaleY: 0.2, y: "40%" }}
                animate={{ opacity: 1, scaleY: 1, y: "0%" }}
                transition={{
                  duration: 0.6,
                  delay: 0.5 + (4 - index) * 0.85 + (index === 0 ? 0.5 : 0),
                  ease: EASE,
                }}>
                <Cover images={images} name={name} round className={s.face} />
                <div>
                  <strong dir={direction} style={{ fontSize: units(size) }}>
                    {name}
                  </strong>
                  <span>
                    {slide.metric === "number"
                      ? formatPlural(entry.plays, "play")
                      : formatListening(entry.ms)}
                    {/* With plays in one month only, there is no strongest. */}
                    {entry.curve.filter((value) => value > 0).length > 1 &&
                      `, most ${recap.kind === "month" ? "on" : "in"} ${formatBucket(entry.peak)}`}
                  </span>
                </div>
              </motion.li>
            );
          })}
        </ol>
      </div>
    );
  },
};
