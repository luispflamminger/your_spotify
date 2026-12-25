import { motion } from "motion/react";

import { countryInText, countryName } from "../../../services/countries";
import { formatPlural } from "../../../ui";
import { formatSpan, inPeriod } from "../format";
import { fitText } from "../story/fitText";
import { EASE, Rise, units, useStill, Words } from "../story/kit";
import { SlideDefinition } from "./definition";

import l from "./layout.module.css";
import s from "./travel.module.css";

const TILTS = [-7, 5, -3, 8, -5, 4];
const MAX_STAMPS = 6;

export const travel: SlideDefinition<"travel"> = {
  seconds: 9,
  world: "sky",
  title: ({ countries }, { period }) =>
    `You listened in ${countries.length} countries ${inPeriod(period)}`,
  explain: ({ countries }) => ({
    text: "The country of your internet connection during a play. A VPN can make this wrong, and downloaded music may count for home. Only imported plays have a country. Public links to your statistics do not show this slide.",
    rows: countries.map(({ code, days, plays }): [string, string] => [
      countryName(code),
      `${formatPlural(days, "day")}, ${formatPlural(plays, "play")}`,
    ]),
  }),
  View: function Travel({ slide }) {
    const still = useStill();
    const { trip, home } = slide;
    const abroad = slide.countries.filter(({ code }) => code !== home);
    const stamps = abroad.slice(0, MAX_STAMPS);
    return (
      <div className={l.split}>
        <div className={l.head}>
          <Words
            as="h2"
            text={
              !home
                ? `Your music was at home in ${abroad.length} countries`
                : abroad.length === 1
                  ? "Your music crossed a border"
                  : `Your music crossed ${abroad.length} borders`
            }
            fit={{ width: 88, height: 40, max: 14 }}
          />
          <Rise at={0.8} className={l.text}>
            The longest stay was in {countryInText(trip.code)},{" "}
            {formatSpan(trip.from, trip.to)}. It sounded like{" "}
            <strong>{trip.artist.name}</strong>.
          </Rise>
        </div>
        <div className={s.page} data-count={Math.min(stamps.length, 5)}>
          {stamps.map(({ code, days, plays }, index) => {
            const name = countryName(code);
            return (
              <motion.div
                key={code}
                className={s.stamp}
                data-shape={index % 3}
                initial={still ? false : { opacity: 0, scale: 2, rotate: 20 }}
                animate={{ opacity: 1, scale: 1, rotate: TILTS[index] }}
                transition={{
                  duration: 0.3,
                  delay: 1.1 + index * 0.32,
                  ease: EASE,
                }}>
                <span>{formatPlural(days, "day")}</span>
                <strong
                  style={{
                    fontSize: units(
                      fitText(name, { width: 32, height: 13, max: 8, min: 3 }),
                    ).replace("var(--u)", "var(--s)"),
                  }}>
                  {name}
                </strong>
                <span>{formatPlural(plays, "play")}</span>
              </motion.div>
            );
          })}
        </div>
      </div>
    );
  },
};
