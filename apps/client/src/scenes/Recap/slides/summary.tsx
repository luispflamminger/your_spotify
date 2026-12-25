import { motion } from "motion/react";

import { directionOf } from "../../../services/bidi";
import { formatCount } from "../../../ui";
import { CoverArt, useCoverColors } from "../art/CoverArt";
import { formatMinutes, periodTitle } from "../format";
import { ROLE_TEXTS } from "../roles";
import { fitText } from "../story/fitText";
import { Rise, units, useStill } from "../story/kit";
import { SlideDefinition } from "./definition";

import s from "./summary.module.css";

/** Columns of the artwork: a little wider than high. */
const columnsFor = (tiles: number) =>
  tiles <= 3 ? tiles : Math.ceil(Math.sqrt(tiles * 1.25));

export const summary: SlideDefinition<"summary"> = {
  seconds: 12,
  world: "paper",
  title: ({ artists, songs, ms }, { period }) =>
    [
      `${periodTitle(period)}: ${formatMinutes(ms)} minutes`,
      artists[0] && `first ${artists[0].name}`,
      songs[0] && `best song ${songs[0].name}`,
    ]
      .filter(Boolean)
      .join(", "),
  explain: (slide) => ({
    text: "The poster repeats the numbers of the slides before. The art is made of your data: one tile for each part of the time. A larger shape means more music, its corner shows the time of day, and its colour the artist you played most.",
    rows: [
      ["Plays", formatCount(slide.plays)],
      ["Minutes", formatMinutes(slide.ms)],
      ...(slide.genre ? [["Genre", slide.genre] as [string, string]] : []),
      ...(slide.role
        ? [["Role", ROLE_TEXTS[slide.role].name] as [string, string]]
        : []),
    ],
  }),
  View: function Summary({ slide, recap }) {
    const still = useStill();
    const colors = useCoverColors(recap.cover, recap.period);
    const title = periodTitle(recap.period);
    const lists = [
      ["Artists", slide.artists.map(({ id, name }) => ({ id, name }))],
      ["Songs", slide.songs.map(({ id, name }) => ({ id, name }))],
    ] as const;
    return (
      <div className={s.root}>
        <motion.div
          className={s.art}
          initial={still ? false : { clipPath: "inset(0 0 100% 0)" }}
          animate={{ clipPath: "inset(0 0 0% 0)" }}
          transition={{ duration: 1.3, ease: [0.7, 0, 0.2, 1] }}>
          <CoverArt
            cover={recap.cover}
            colors={colors}
            columns={columnsFor(recap.cover.tiles.length)}
          />
        </motion.div>
        <div className={s.words}>
          <Rise at={0.7} className={s.title}>
            <h2
              style={{
                fontSize: units(
                  fitText(title, { width: 88, height: 26, max: 34, min: 8 }),
                ),
              }}>
              {title}
            </h2>
          </Rise>
          <div className={s.lists}>
            {lists
              .filter(([, entries]) => entries.length > 0)
              .map(([label, entries], column) => (
                <Rise key={label} at={1 + column * 0.15}>
                  <h3>{label}</h3>
                  <ol>
                    {entries.slice(0, 5).map(({ id, name }) => (
                      <li key={id}>
                        <span dir={directionOf(name)}>{name}</span>
                      </li>
                    ))}
                  </ol>
                </Rise>
              ))}
          </div>
          <Rise at={1.4} className={s.facts}>
            <p>
              <strong>{formatMinutes(slide.ms)}</strong> minutes
            </p>
            {slide.role && (
              <p>
                <strong>{ROLE_TEXTS[slide.role].name}</strong>
                {slide.genre && ` of ${slide.genre}`}
              </p>
            )}
          </Rise>
        </div>
      </div>
    );
  },
};
