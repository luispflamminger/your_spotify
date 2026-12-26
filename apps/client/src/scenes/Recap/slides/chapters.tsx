import { motion } from "motion/react";

import { formatPlural } from "../../../ui";
import { formatBucket, formatDay, formatDuration, joinNames } from "../format";
import { fitText } from "../story/fitText";
import { EASE, Rise, units, useStill, Words } from "../story/kit";
import { SlideDefinition } from "./definition";

import s from "./chapters.module.css";
import l from "./layout.module.css";

const DAY = 86_400_000;
const SPINES = [
  ["#ff6b3d", "#210b04"],
  ["#2233c4", "#f6f1ff"],
  ["#ffcb42", "#26170a"],
  ["#0f3d32", "#eaf6df"],
  ["#ffb5c4", "#390a1b"],
  ["#5a1a4a", "#ffe9ee"],
  ["#a5d3ff", "#0d1a3b"],
  ["#c42b3a", "#fff1e6"],
] as const;
const NUMBERS = [
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
];

const days = ({ from, to }: { from: string; to: string }) =>
  (Date.parse(to) - Date.parse(from)) / DAY + 1;

export const chapters: SlideDefinition<"chapters"> = {
  seconds: 11,
  world: "paper",
  title: ({ chapters: list }) =>
    `${list.length} chapters: ${list.map(({ artists }) => artists[0]!.name).join(", ")}`,
  explain: ({ chapters: list }, { kind }) => ({
    text: "We cut the time where the mix of your artists changed most. A new chapter only begins when the parts differ clearly. The names are the artists who belong more to this chapter than to the others.",
    rows: list.map(({ from, to, plays, ms, artists }): [string, string] => [
      `${formatDay(from, kind === "all" ? "month" : "short")} to ${formatDay(to, kind === "all" ? "month" : "short")}`,
      `${joinNames(artists.map(({ name }) => name))}, ${formatPlural(plays, "play")}, ${formatDuration(ms)}`,
    ]),
  }),
  View: function Chapters({ slide, recap }) {
    const still = useStill();
    const list = slide.chapters;
    const total = list.reduce((sum, chapter) => sum + days(chapter), 0);
    const label = (day: string) =>
      recap.kind === "all"
        ? formatDay(day, "month")
        : formatBucket(day.slice(0, 7));
    return (
      <div className={l.split}>
        <div className={l.head}>
          <Words
            as="h2"
            text={
              list.length === 1
                ? "One long chapter"
                : `A story in ${NUMBERS[list.length - 1]?.toLowerCase() ?? list.length} chapters`
            }
            fit={{ width: 88, height: 27, max: 14 }}
          />
          <Rise at={0.6} className={l.text}>
            {list.length === 1
              ? `${list[0]!.artists[0]!.name} was there from the first page to the last.`
              : `It began with ${list[0]!.artists[0]!.name} and ended with ${list.at(-1)!.artists[0]!.name}.`}
          </Rise>
        </div>
        <div className={s.shelf}>
          {list.map((chapter, index) => {
            const [ground, ink] = SPINES[index % SPINES.length]!;
            const share = days(chapter) / total;
            // Every spine is wide enough for its text.
            const width = 13 / 88 + share * (1 - (13 / 88) * list.length);
            const names = chapter.artists.map(({ name }) => name);
            return (
              <motion.div
                key={chapter.from}
                className={s.book}
                style={{
                  flexGrow: width,
                  // Books of a shelf do not have the same height.
                  height: `${[100, 91, 96, 87, 94][index % 5]}%`,
                  background: ground,
                  color: ink,
                }}
                initial={
                  still ? false : { y: "-120%", rotate: index % 2 ? 6 : -6 }
                }
                animate={{ y: "0%", rotate: 0 }}
                transition={{
                  duration: 0.9,
                  delay: 0.7 + index * 0.28,
                  ease: EASE,
                }}>
                <b>{index + 1}</b>
                <div className={s.names}>
                  <strong
                    style={{
                      fontSize: units(
                        fitText(names[0]!, {
                          width: 58,
                          height: Math.max(9, width * 70),
                          max: 14,
                          min: 4.6,
                        }),
                      ),
                    }}>
                    {names[0]}
                  </strong>
                  {width > 0.24 && names.length > 1 && (
                    <span>with {joinNames(names.slice(1))}</span>
                  )}
                </div>
                <time>{label(chapter.from)}</time>
              </motion.div>
            );
          })}
        </div>
      </div>
    );
  },
};
