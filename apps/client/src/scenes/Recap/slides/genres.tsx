import { motion } from "motion/react";

import { formatCount, formatShare } from "../../../ui";
import { inPeriod, joinNames } from "../format";
import { fitText } from "../story/fitText";
import { Rise, units, useStill, Words } from "../story/kit";
import { SlideDefinition } from "./definition";

import s from "./genres.module.css";

/** Ground and text of the layers, the largest at the bottom. */
const LAYERS = [
  ["#ff7a4d", "#2a0d05"],
  ["#ffcf4a", "#2a1b05"],
  ["#ff9cbd", "#3a0a1f"],
  ["#8ed0c2", "#07251f"],
  ["#8b7cf0", "#120a33"],
] as const;

/** A wavy upper edge. Each layer has its own wave. */
const wave = (index: number) => {
  const shift = 6 + index * 5;
  return `M0 40V${14 + (index % 2) * 6}C${20 + shift} ${-6 + index * 3} ${45 - shift} ${34 - index * 2} 100 ${10 + ((index * 7) % 13)}S${160 + shift} ${30 - index * 4} 200 ${8 + (index % 3) * 6}V40Z`;
};

export const genres: SlideDefinition<"genres"> = {
  seconds: 10,
  world: "plum",
  chrome: { bottom: "#2b0d04" },
  title: (slide, { period }) =>
    `Your main genre ${inPeriod(period)} was ${slide.genres[0]!.label}`,
  explain: (slide) => ({
    text: `Spotify no longer gives genres. These come from open music databases, per artist. An artist with several genres counts for each of them with a part. ${formatShare(slide.coverage)} of your listening time belongs to artists with a known genre.`,
    rows: [
      ...slide.genres.map(({ label, share }): [string, string] => [
        label,
        formatShare(share),
      ]),
      ["Genres above half a percent", formatCount(slide.count)],
    ],
  }),
  View: function Genres({ slide }) {
    const still = useStill();
    const { genres: list } = slide;
    const largest = list[0]!.share;
    return (
      <div className={s.root}>
        <div className={s.head}>
          <Words
            as="h2"
            text={`${slide.count} genres, layer by layer`}
            fit={{ width: 88, height: 27, max: 12 }}
          />
        </div>
        <div className={s.rock}>
          {/* The base falls first, so the list goes from below to above. */}
          {[...list].reverse().map((genre, position) => {
            const index = list.length - 1 - position;
            const [ground, ink] = LAYERS[index]!;
            return (
              <motion.div
                key={genre.genre}
                className={s.layer}
                style={{
                  // Thin layers still need room for their name.
                  flexGrow: 0.42 + genre.share / largest,
                  background: ground,
                  color: ink,
                  zIndex: 5 - index,
                }}
                initial={still ? false : { y: "-160cqh" }}
                animate={{ y: 0 }}
                transition={{
                  type: "spring",
                  bounce: 0.18,
                  duration: 0.95,
                  delay: 0.5 + index * 0.45,
                }}>
                {/* The edge is above the layer. */}
                <svg
                  viewBox="0 0 200 40"
                  preserveAspectRatio="none"
                  className={s.edge}
                  aria-hidden>
                  <path d={wave(index)} fill={ground} />
                </svg>
                <strong
                  style={{
                    fontSize: units(
                      fitText(genre.label, {
                        width: 70,
                        height: index === 0 ? 22 : 11,
                        max: 9 + (genre.share / largest) * 6,
                      }),
                    ),
                  }}>
                  {genre.label}
                </strong>
                <span className={s.share}>{formatShare(genre.share)}</span>
                <Rise at={1.1 + index * 0.45} className={s.artists}>
                  {joinNames(genre.artists.slice(0, index === 0 ? 3 : 2))}
                </Rise>
              </motion.div>
            );
          })}
        </div>
      </div>
    );
  },
};
