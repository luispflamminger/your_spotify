import { motion } from "motion/react";

import { RecapArtist } from "../../../services/apis/recap";
import { formatCount, formatListening, formatShare } from "../../../ui";
import { periodTitle } from "../format";
import { Cover, EASE, Rise, useStill, Words } from "../story/kit";
import { SlideDefinition } from "./definition";

import l from "./layout.module.css";
import s from "./versus.module.css";

const RADIUS = 50;

/** Distance of two circles that share this part of their area (0 to 1). */
function distanceFor(share: number) {
  let low = 0;
  let high = 2 * RADIUS;
  for (let step = 0; step < 20; step += 1) {
    const distance = (low + high) / 2;
    const half = distance / (2 * RADIUS);
    const common =
      (2 / Math.PI) * (Math.acos(half) - half * Math.sqrt(1 - half * half));
    if (common > share) {
      low = distance;
    } else {
      high = distance;
    }
  }
  return low;
}

const GROUPS = [
  ["gone", "Left behind"],
  ["stayed", "Always there"],
  ["arrived", "New on top"],
] as const;

function headline(overlap: number) {
  if (overlap > 0.7) {
    return "Almost the same person";
  }
  return overlap > 0.4 ? "Half old love, half new" : "You turned the page";
}

function Names({ artists }: { artists: RecapArtist[] }) {
  return artists.slice(0, 3).map((artist) => (
    <li key={artist.id}>
      <Cover images={artist.images} name={artist.name} round />
      <span>{artist.name}</span>
    </li>
  ));
}

export const versus: SlideDefinition<"versus"> = {
  seconds: 11,
  world: "plum",
  title: ({ overlap, previous }, { period }) =>
    `${periodTitle(previous)} and ${periodTitle(period)} have ${formatShare(overlap)} in common`,
  explain: ({ now, before, overlap, previous }, { period }) => ({
    text: "For each artist we compare the part of your plays in both times. The smaller parts together are what both have in common. The names are artists from the top of one or both times.",
    rows: [
      ["In common", formatShare(overlap)],
      ...(
        [
          ["Listening time", "ms", formatListening],
          ["Plays", "plays", formatCount],
          ["Songs", "songs", formatCount],
          ["Artists", "artists", formatCount],
        ] as const
      ).map(([label, key, format]): [string, string] => [
        label,
        `${format(before[key])} in ${periodTitle(previous)}, ${format(now[key])} in ${periodTitle(period)}`,
      ]),
    ],
  }),
  View: function Versus({ slide, recap }) {
    const still = useStill();
    const offset = distanceFor(slide.overlap) / 2;
    const groups = GROUPS.filter(([key]) => slide[key].length > 0);
    return (
      <div className={l.split}>
        <div className={l.head}>
          <Words
            as="h2"
            text={headline(slide.overlap)}
            fit={{ width: 88, height: 27, max: 13 }}
          />
          <Rise at={0.7} className={l.text}>
            {formatShare(slide.overlap)} of your music is the same as in{" "}
            {periodTitle(slide.previous)}.
          </Rise>
        </div>
        <div className={s.figure}>
          <svg viewBox="-102 -52 204 104" className={s.circles} aria-hidden>
            {[-1, 1].map((side) => (
              <motion.circle
                key={side}
                r={RADIUS}
                className={side < 0 ? s.before : s.now}
                initial={still ? false : { x: side * 160 }}
                animate={{ x: side * offset }}
                transition={{ duration: 1.8, delay: 0.6, ease: EASE }}
              />
            ))}
            {[-1, 1].map((side) => {
              // In the middle of the part that belongs to one circle only.
              const x = side * Math.max(offset / 2 + RADIUS / 2, 27);
              return (
                <text key={side} x={x} y="4" className={s.year}>
                  {periodTitle(side < 0 ? slide.previous : recap.period)
                    .replace(/ \d{4}$/, "")
                    .slice(0, 9)}
                </text>
              );
            })}
          </svg>
          <div className={s.groups}>
            {groups.map(([key, label], index) => (
              <Rise key={key} at={1.8 + index * 0.3}>
                <h3>{label}</h3>
                <ul>
                  <Names artists={slide[key]} />
                </ul>
              </Rise>
            ))}
          </div>
        </div>
      </div>
    );
  },
};
