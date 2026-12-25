import clsx from "clsx";
import { motion } from "motion/react";
import { CSSProperties } from "react";

import { SlideOf } from "../../../services/apis/recap";
import { getFirstWeekday } from "../../../services/locale";
import { formatCount, formatListening } from "../../../ui";
import { formatBucket, formatDay } from "../format";
import { EASE, Rise, useStill, Words } from "../story/kit";
import { SlideDefinition } from "./definition";

import s from "./calendar.module.css";
import l from "./layout.module.css";

interface Row {
  key: string;
  label: string;
  /** Undefined: this day is not in the calendar. */
  cells: ({ key: string; ms: number } | undefined)[];
}

const DAY_MS = 86_400_000;
const addDays = (day: string, days: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS)
    .toISOString()
    .slice(0, 10);

/** Months of days, weeks of days, or years of months. */
function buildRows(slide: SlideOf<"calendar">, isMonth: boolean): Row[] {
  const values = new Map(slide.cells.map(({ key, ms }) => [key, ms]));
  const cell = (key: string) =>
    key >= slide.first.slice(0, key.length) &&
    key <= slide.last.slice(0, key.length)
      ? { key, ms: values.get(key) ?? 0 }
      : undefined;
  if (slide.unit === "month") {
    const first = Number(slide.first.slice(0, 4));
    const last = Number(slide.last.slice(0, 4));
    return Array.from({ length: last - first + 1 }, (_, index) => ({
      key: String(first + index),
      label: String(first + index),
      cells: Array.from({ length: 12 }, (__, month) =>
        cell(`${first + index}-${String(month + 1).padStart(2, "0")}`),
      ),
    }));
  }
  if (isMonth) {
    const weekday =
      (new Date(slide.first).getUTCDay() + 6 - getFirstWeekday() + 7) % 7;
    const weekStart = addDays(slide.first, -weekday);
    const weeks = Math.ceil((weekday + slide.totalDays) / 7);
    return Array.from({ length: weeks }, (_, week) => ({
      key: String(week),
      label: "",
      cells: Array.from({ length: 7 }, (__, day) =>
        cell(addDays(weekStart, week * 7 + day)),
      ),
    }));
  }
  const [firstMonth, lastMonth] = [slide.first, slide.last].map((day) =>
    Number(day.slice(5, 7)),
  ) as [number, number];
  return Array.from({ length: lastMonth - firstMonth + 1 }, (_, index) => {
    const month = `${slide.first.slice(0, 4)}-${String(firstMonth + index).padStart(2, "0")}`;
    return {
      key: month,
      label: formatBucket(month, true),
      cells: Array.from({ length: 31 }, (__, day) => {
        const key = `${month}-${String(day + 1).padStart(2, "0")}`;
        return Number.isNaN(Date.parse(key)) || addDays(key, 0) !== key
          ? undefined
          : cell(key);
      }),
    };
  });
}

/** Four levels with the same number of cells, so that one big day does not
 * make all others look empty. */
function levelOf(cells: { ms: number }[]) {
  const sorted = cells.map(({ ms }) => ms).sort((a, b) => a - b);
  const limit = (part: number) =>
    sorted[Math.floor(part * (sorted.length - 1))] ?? 0;
  const limits = [limit(0.25), limit(0.5), limit(0.8)];
  return (ms: number) =>
    ms === 0 ? 0 : 1 + limits.filter((value) => ms > value).length;
}

export const calendar: SlideDefinition<"calendar"> = {
  seconds: 9,
  world: "paper",
  title: ({ activeDays, totalDays }) =>
    `Music on ${formatCount(activeDays)} of ${formatCount(totalDays)} days`,
  explain: (slide) => ({
    text: `Each field is one ${slide.unit}. The darker it is, the more you listened. The four shades have about the same number of ${slide.unit}s.`,
    rows: [
      ["Days with music", formatCount(slide.activeDays)],
      ["Days in total", formatCount(slide.totalDays)],
      [
        `Strongest ${slide.unit}`,
        slide.unit === "day"
          ? formatDay(slide.best.key)
          : formatDay(`${slide.best.key}-01`, "month"),
      ],
      ["Music on it", formatListening(slide.best.ms)],
    ],
  }),
  View: function Calendar({ slide, recap }) {
    const still = useStill();
    const isMonth = recap.kind === "month";
    const rows = buildRows(slide, isMonth);
    const level = levelOf(slide.cells);
    const silent = slide.totalDays - slide.activeDays;
    return (
      <div className={clsx(l.split, s.root)}>
        <div className={l.head}>
          <Words
            as="h2"
            text={
              silent === 0
                ? "Not one day without music"
                : `${formatCount(slide.activeDays)} days with music`
            }
            fit={{ width: 88, height: 40, max: 15 }}
          />
          <Rise at={0.8} className={l.text}>
            {silent > 0 && `And ${formatCount(silent)} without. `}
            {slide.unit === "day"
              ? `${formatDay(slide.best.key)} was the loudest of them all.`
              : `${formatDay(`${slide.best.key}-01`, "month")} was the loudest month of them all.`}
          </Rise>
        </div>
        <div
          className={clsx(l.figure, s.grid, {
            [s.round!]: isMonth || slide.unit === "month",
            [s.month!]: isMonth,
          })}
          style={
            {
              "--letters": Math.max(
                4,
                ...rows.map(({ label }) => label?.length ?? 0),
              ),
            } as CSSProperties
          }>
          {rows.map((row, y) => (
            <div
              key={row.key}
              className={s.row}
              style={{ "--cells": row.cells.length } as CSSProperties}>
              {row.label && <span>{row.label}</span>}
              {row.cells.map((entry, x) =>
                entry ? (
                  <motion.i
                    key={x}
                    className={clsx(s[`level${level(entry.ms)}`], {
                      [s.best!]: entry.key === slide.best.key,
                    })}
                    initial={still ? false : { opacity: 0, y: "-160%" }}
                    animate={{ opacity: 1, y: "0%" }}
                    transition={{
                      duration: 0.5,
                      delay: 0.4 + y * 0.09 + x * 0.018,
                      ease: EASE,
                    }}>
                    {isMonth && Number(entry.key.slice(8))}
                  </motion.i>
                ) : (
                  <b key={x} />
                ),
              )}
            </div>
          ))}
        </div>
      </div>
    );
  },
};
