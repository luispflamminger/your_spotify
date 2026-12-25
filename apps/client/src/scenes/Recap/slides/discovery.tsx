import { motion } from "motion/react";

import { formatCount, formatPlural, formatShare } from "../../../ui";
import {
  dayStyle,
  formatBucket,
  formatDate,
  formatDay,
  inPeriod,
} from "../format";
import { fitText } from "../story/fitText";
import { Count, EASE, Rise, units, useStill } from "../story/kit";
import { SlideDefinition } from "./definition";

import s from "./discovery.module.css";
import l from "./layout.module.css";

const TILTS = [-4, 3, -2.5, 4.5, -3.5];
const BADGES = ["#d8391a", "#2436c9", "#0f5a46", "#7a1f63", "#1b1613"];

export const discovery: SlideDefinition<"discovery"> = {
  seconds: 10,
  world: "rose",
  title: ({ count }, { period }) =>
    `You met ${formatCount(count)} new artists ${inPeriod(period)}`,
  explain: (slide) => ({
    text: "An artist is new when the first play in your whole history is in this time. The first 90 days of your history do not count, because everything is new then.",
    rows: [
      ["New artists", formatCount(slide.count)],
      ...(slide.share !== undefined
        ? ([["Part of all plays", formatShare(slide.share)]] as [
            string,
            string,
          ][])
        : []),
      [
        `Most in one day, ${formatDay(slide.busiest.date, "full")}`,
        formatCount(slide.busiest.count),
      ],
      ...slide.top.map((artist): [string, string] => [
        artist.name,
        formatPlural(artist.plays, "play"),
      ]),
    ],
  }),
  View: function Discovery({ slide, recap }) {
    const still = useStill();
    const number = formatCount(slide.count);
    const strongest = slide.buckets.reduce((a, b) =>
      b.count > a.count ? b : a,
    );
    return (
      <div className={l.split}>
        <div className={l.head}>
          <div className={s.title}>
            <span
              style={{
                fontSize: units(
                  fitText(number, { width: 88, height: 34, max: 36 }),
                ),
              }}>
              <Count value={slide.count} format={formatCount} />
            </span>
            <strong>{recap.kind === "all" ? "artists" : "new artists"}</strong>
          </div>
          <Rise at={0.8} className={l.text}>
            {slide.share !== undefined
              ? `They got ${formatShare(slide.share)} of all your plays. `
              : ""}
            {recap.kind === "month"
              ? slide.busiest.count > 1 &&
                `On ${formatDay(slide.busiest.date, dayStyle(recap.kind))} alone, you met ${formatCount(slide.busiest.count)} of them. `
              : `${formatBucket(strongest.key)} brought the most. `}
            {slide.top.length > 0
              ? "These stayed the longest:"
              : "Not one of them got a second play: there was always somebody new."}
          </Rise>
        </div>
        <div className={s.badges}>
          {slide.top.map((artist, index) => (
            <motion.div
              key={artist.id}
              className={s.badge}
              style={{ background: BADGES[index] }}
              initial={still ? false : { opacity: 0, scale: 1.7, rotate: 14 }}
              animate={{ opacity: 1, scale: 1, rotate: TILTS[index] }}
              transition={{
                duration: 0.4,
                delay: 1.3 + index * 0.4,
                ease: EASE,
              }}>
              <span>
                {recap.kind === "all" ? "Met" : "Hello, we met"} on{" "}
                {formatDate(
                  artist.firstAt,
                  recap.timezone,
                  dayStyle(recap.kind),
                )}
              </span>
              <strong
                style={{
                  fontSize: units(
                    fitText(artist.name, {
                      width: 34,
                      height: 15,
                      max: 11,
                      min: 4,
                    }),
                  ),
                }}>
                {artist.name}
              </strong>
              <span>{formatPlural(artist.plays, "play")} since then</span>
            </motion.div>
          ))}
        </div>
      </div>
    );
  },
};
