import { motion } from "motion/react";

import { directionOf } from "../../../services/bidi";
import { formatCount, formatListening, formatPlural } from "../../../ui";
import { inPeriod } from "../format";
import { fitText } from "../story/fitText";
import { Cover, EASE, units, useStill } from "../story/kit";
import { SlideDefinition } from "./definition";

import s from "./topSongs.module.css";

/** Place 1 to 5: ground and text. */
const BANDS = [
  ["#ff6b3d", "#210b04"],
  ["#ffcb42", "#26170a"],
  ["#ffb5c4", "#390a1b"],
  ["#bce7cd", "#0b2a21"],
  ["#a5d3ff", "#0d1a3b"],
] as const;

export const topSongs: SlideDefinition<"topSongs"> = {
  seconds: 12,
  world: "night",
  title: (_, { period }) => `Your top songs ${inPeriod(period)}`,
  explain: ({ songs }) => ({
    text: "Your settings decide whether plays or listening time make the order. Songs with the same number share a place.",
    rows: songs.map(({ track, plays, ms, rank }): [string, string] => [
      `${rank}. ${track.name}`,
      `${formatCount(plays)}×, ${formatListening(ms)}`,
    ]),
  }),
  View: function TopSongs({ slide, recap }) {
    const still = useStill();
    return (
      <ol className={s.root}>
        {slide.songs.slice(0, 5).map((song, index) => {
          const [ground, ink] = BANDS[index]!;
          return (
            <motion.li
              key={song.track.id}
              className={s.band}
              style={{ background: ground, color: ink }}
              // From the last place to the first, from both sides in turn.
              initial={still ? false : { x: index % 2 ? "101%" : "-101%" }}
              animate={{ x: "0%" }}
              transition={{
                duration: 0.8,
                delay: 0.3 + (4 - index) * 0.95 + (index === 0 ? 0.6 : 0),
                ease: EASE,
              }}>
              <span className={s.place}>{song.rank}</span>
              <div>
                <strong
                  dir={directionOf(song.track.name)}
                  style={{
                    fontSize: units(
                      fitText(song.track.name, {
                        width: index === 0 ? 56 : 50,
                        height: index === 0 ? 30 : 13,
                        max: index === 0 ? 13 : 7.5,
                        min: index === 0 ? 5 : 3.6,
                      }),
                    ),
                  }}>
                  {song.track.name}
                </strong>
                <p>
                  {song.track.artist.name}
                  <span>
                    ,{" "}
                    {recap.metric === "number"
                      ? formatPlural(song.plays, "play")
                      : formatListening(song.ms)}
                  </span>
                </p>
              </div>
              <Cover
                images={song.track.images}
                name={song.track.name}
                className={s.cover}
              />
            </motion.li>
          );
        })}
      </ol>
    );
  },
};
