import { motion, MotionValue, useTransform } from "motion/react";

import { directionOf } from "../../../services/bidi";
import { formatCount, formatListening, formatPlural } from "../../../ui";
import { formatBucket, inPeriod } from "../format";
import { Cover, Rise, useProgress, useStep, Words } from "../story/kit";
import { SlideDefinition } from "./definition";

import l from "./layout.module.css";
import s from "./race.module.css";

const COLORS = [
  "#ff7f55",
  "#ffcf4a",
  "#7fc4ff",
  "#8fe0b0",
  "#ff9cc4",
  "#b8a6ff",
];
const SECONDS = 8;
/** Lanes below the last one, for artists who come from further back. */
const LAST_ROW = 7;

interface LaneProps {
  ranks: (number | null)[];
  color: string;
  progress: MotionValue<number>;
  images: Parameters<typeof Cover>[0]["images"];
  name: string;
}

const rowOf = (rank: number | null | undefined) =>
  Math.min(rank ?? LAST_ROW, LAST_ROW);

const toY = (row: number) => ((row - 0.5) / LAST_ROW) * 100;

function Lane({ ranks, color, progress, images, name }: LaneProps) {
  const steps = ranks.map((_, index) => index / Math.max(1, ranks.length - 1));
  const left = useTransform(progress, (value) => `${value * 100}%`);
  const top = useTransform(
    progress,
    steps.length > 1 ? steps : [0, 1],
    steps.length > 1
      ? ranks.map((rank) => `${toY(rowOf(rank))}%`)
      : [`${toY(rowOf(ranks[0]))}%`, `${toY(rowOf(ranks[0]))}%`],
  );
  return (
    <motion.div className={s.head} style={{ left, top, borderColor: color }}>
      <Cover images={images} name={name} round />
    </motion.div>
  );
}

export const race: SlideDefinition<"race"> = {
  seconds: 13,
  world: "night",
  title: ({ lanes }, { period }) =>
    `The race for the first place ${inPeriod(period)}, won by ${lanes[0]!.artist.name}`,
  explain: (slide, { kind }) => ({
    text: `The ranking after each ${kind === "all" ? "year" : kind === "year" ? "month" : "day"}, when everything since the start counts. It shows the six artists who were ahead at the end. The lowest line means place 7 or lower.`,
    rows: [
      ...slide.lanes.map(({ artist, total }, index): [string, string] => [
        `${index + 1}. ${artist.name}`,
        slide.metric === "number"
          ? formatPlural(total, "play")
          : formatListening(total),
      ]),
      ["Changes at the top", formatCount(slide.leadChanges)],
    ],
  }),
  View: function Race({ slide, recap }) {
    const progress = useProgress(SECONDS, 0.8, true);
    const { buckets, lanes, decision, leadChanges } = slide;
    const step = useStep(progress, buckets.length - 1);
    const winner = lanes[0]!.artist.name;
    const reveal = useTransform(
      progress,
      (value) => `inset(-10% ${100 - value * 100}% -10% -10%)`,
    );
    const over = step === buckets.length - 1;
    return (
      <div className={s.root}>
        <div className={s.title}>
          <Words
            as="h2"
            key={over ? "over" : "running"}
            text={over ? `${winner} takes it` : "Six artists, one first place"}
            fit={{ width: 88, height: 26, max: 12, min: 6 }}
          />
          <Rise at={0.5} className={l.text}>
            {over ? (
              leadChanges === 0 ? (
                "In front from the first day to the last."
              ) : (
                <>
                  Decided {recap.kind === "month" ? "on" : "in"}{" "}
                  {formatBucket(decision.bucket)}, when {decision.from} lost the
                  lead.
                </>
              )
            ) : (
              <strong>{formatBucket(buckets[step]!)}</strong>
            )}
          </Rise>
        </div>
        <div className={s.track}>
          <div className={s.plot} aria-hidden>
            <motion.svg
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              style={{ clipPath: reveal }}>
              {[...lanes].reverse().map((lane, position) => {
                const index = lanes.length - 1 - position;
                const points = lane.ranks
                  .map(
                    (rank, x) =>
                      `${(x / Math.max(1, buckets.length - 1)) * 100} ${toY(rowOf(rank))}`,
                  )
                  .join("L");
                return (
                  <path
                    key={lane.artist.id}
                    d={`M${points}`}
                    className={s.line}
                    stroke={COLORS[index]}
                  />
                );
              })}
            </motion.svg>
            {[...lanes].reverse().map((lane, position) => (
              <Lane
                key={lane.artist.id}
                ranks={lane.ranks}
                color={COLORS[lanes.length - 1 - position]!}
                progress={progress}
                images={lane.artist.images}
                name={lane.artist.name}
              />
            ))}
          </div>
          <ol className={s.legend}>
            {lanes.map((lane, index) => (
              <li key={lane.artist.id}>
                <i style={{ background: COLORS[index] }} aria-hidden />
                <span dir={directionOf(lane.artist.name)}>
                  {lane.artist.name}
                </span>
              </li>
            ))}
          </ol>
        </div>
      </div>
    );
  },
};
