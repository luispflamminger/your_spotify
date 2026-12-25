import { motion, useMotionValue, useSpring, useTransform } from "motion/react";
import { PointerEvent } from "react";

import { directionOf } from "../../../services/bidi";
import {
  formatCount,
  formatListening,
  formatPlural,
  formatShare,
} from "../../../ui";
import { formatDate, inPeriod, periodTitle } from "../format";
import { fitText } from "../story/fitText";
import { Cover, EASE, Rise, units, useStill, Words } from "../story/kit";
import { SlideDefinition } from "./definition";

import s from "./fanCard.module.css";
import l from "./layout.module.css";

const TILT = 14;

export const fanCard: SlideDefinition<"fanCard"> = {
  seconds: 10,
  world: "cobalt",
  artwork: { images: (slide) => slide.artist.images, mood: "deep" },
  title: ({ artist, days }) =>
    `You listened to ${artist.name} on ${formatPlural(days, "day")}`,
  explain: (slide, { timezone }) => ({
    text: "Your first artist in numbers. Only songs count where this artist comes first.",
    rows: [
      ["Plays", formatCount(slide.plays)],
      ["Listening time", formatListening(slide.ms)],
      ["Part of all plays", formatShare(slide.share)],
      ...(slide.firstHeardAt
        ? ([
            ["First heard", formatDate(slide.firstHeardAt, timezone, "full")],
          ] as [string, string][])
        : []),
      ["Different songs", formatCount(slide.songs)],
      ["Different days", formatCount(slide.days)],
      ["Days in a row", formatCount(slide.streak)],
    ],
  }),
  View: function FanCard({ slide, recap }) {
    const still = useStill();
    const { artist } = slide;
    const x = useMotionValue(0);
    const y = useMotionValue(0);
    const rotateY = useSpring(
      useTransform(x, (value) => value * TILT),
      { stiffness: 160, damping: 18 },
    );
    const rotateX = useSpring(
      useTransform(y, (value) => -value * TILT),
      { stiffness: 160, damping: 18 },
    );
    const sheen = useTransform(rotateY, (value) => `${50 + value * 4}% 0`);
    const onPointerMove = (event: PointerEvent) => {
      if (still) {
        return;
      }
      const box = event.currentTarget.getBoundingClientRect();
      x.set(((event.clientX - box.left) / box.width) * 2 - 1);
      y.set(((event.clientY - box.top) / box.height) * 2 - 1);
    };
    return (
      <div className={l.split} onPointerMove={onPointerMove}>
        <div className={l.head}>
          <Words
            as="h2"
            text={
              slide.share > 0.15
                ? "One name above all"
                : "There was always one more song"
            }
            fit={{ width: 88, height: 27, max: 12 }}
          />
          <Rise at={0.6} className={l.text}>
            {artist.name} played on {formatPlural(slide.days, "day")}{" "}
            {inPeriod(recap.period)}.
            {slide.firstHeardAt &&
              ` It began on ${formatDate(slide.firstHeardAt, recap.timezone, "full")}.`}
          </Rise>
        </div>
        <motion.div
          className={s.space}
          initial={still ? false : { y: "90%", rotate: 16 }}
          animate={{ y: "0%", rotate: 0 }}
          transition={{ duration: 1.1, delay: 0.7, ease: EASE }}>
          <motion.div className={s.card} style={{ rotateX, rotateY }}>
            <div className={s.top}>
              <span>No. 1</span>
              <span>{periodTitle(recap.period)}</span>
            </div>
            <Cover
              images={artist.images}
              name={artist.name}
              className={s.face}
            />
            <strong
              dir={directionOf(artist.name)}
              className={s.name}
              style={{
                fontSize: units(
                  fitText(artist.name, {
                    width: 54,
                    height: 13,
                    max: 10,
                    min: 4,
                  }),
                ),
              }}>
              {artist.name}
            </strong>
            <dl>
              {(
                [
                  [slide.plays === 1 ? "play" : "plays", slide.plays],
                  [slide.songs === 1 ? "song" : "songs", slide.songs],
                  slide.streak > 1
                    ? ["days in a row", slide.streak]
                    : [slide.days === 1 ? "day" : "days", slide.days],
                ] satisfies [string, number][]
              ).map(([label, value]) => (
                <div key={label}>
                  <dd>{formatCount(value)}</dd>
                  <dt>{label}</dt>
                </div>
              ))}
            </dl>
            <p>Most played: {slide.topTracks[0]!.name}</p>
            <motion.i
              className={s.sheen}
              style={{ backgroundPosition: sheen }}
            />
          </motion.div>
        </motion.div>
      </div>
    );
  },
};
