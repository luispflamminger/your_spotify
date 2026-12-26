import { useState } from "react";

import { getFirstWeekday } from "../../services/locale";
import { Button, formatListening } from "../../ui";
import { DataList, useWidth } from "./chartTools";
import { addDays, DAY_MS, formatLongDay, nameOfMonth } from "./dates";
import { DayDialog } from "./DayDialog";
import { HeatKey } from "./Rhythm";

import s from "./Calendar.module.css";

const WEEKS = 53;
const STRIP_ROW = 18;
const LABEL_WIDTH = 40;

const dayNumber = (key: string) => Date.parse(key) / DAY_MS;
const yearStart = (year: number) => Date.UTC(year, 0, 1) / DAY_MS;

/** All years as strips of weeks, and the chosen year with all its days. */
export function Calendar({
  firstDay,
  days,
}: {
  firstDay: string;
  days: number[];
}) {
  const start = dayNumber(firstDay);
  const lastYear = Number(addDays(firstDay, days.length - 1).slice(0, 4));
  const firstYear = Number(firstDay.slice(0, 4));
  const years = Array.from(
    { length: lastYear - firstYear + 1 },
    (_, index) => firstYear + index,
  );
  const [year, setYear] = useState(lastYear);
  const [open, setOpen] = useState<string>();
  const [box, width] = useWidth();
  const minutesOf = (day: number) => days[day - start];

  const dayLevel = levels(days);
  const weeks = years.map((entry) =>
    Array.from({ length: WEEKS }, (_, week) => {
      const from = yearStart(entry) + week * 7;
      const end = Math.min(from + 7, yearStart(entry + 1));
      let sum = 0;
      for (let day = from; day < end; day += 1) {
        sum += minutesOf(day) ?? 0;
      }
      return sum;
    }),
  );
  const weekLevel = levels(weeks.flat());
  const cell = Math.max(0, (width - LABEL_WIDTH) / WEEKS);
  const total = weeks[years.indexOf(year)]!.reduce(
    (sum, value) => sum + value,
    0,
  );

  return (
    <div>
      <div ref={box} className={s.strips} role="radiogroup" aria-label="Year">
        {width > 0 &&
          years.map((entry, row) => (
            <button
              key={entry}
              type="button"
              role="radio"
              aria-checked={entry === year}
              onClick={() => setYear(entry)}>
              <span>{entry}</span>
              <svg width={width - LABEL_WIDTH} height={STRIP_ROW} aria-hidden>
                {weeks[row]!.map((value, week) => (
                  <rect
                    key={week}
                    x={week * cell}
                    width={Math.max(1, cell - 1)}
                    height={STRIP_ROW}
                    rx={cell > 8 ? 2 : 1}
                    style={{ fill: `var(--heat-${weekLevel(value)})` }}
                  />
                ))}
              </svg>
            </button>
          ))}
      </div>

      <div className={s.header}>
        <h3>{year}</h3>
        <span>{formatListening(total * 60_000)} of music</span>
        <div>
          {year > firstYear && (
            <Button size="sm" onClick={() => setYear(year - 1)}>
              {year - 1}
            </Button>
          )}
          {year < lastYear && (
            <Button size="sm" onClick={() => setYear(year + 1)}>
              {year + 1}
            </Button>
          )}
        </div>
      </div>
      <div className={s.months}>
        {Array.from({ length: 12 }, (_, index) => {
          const from = Date.UTC(year, index, 1) / DAY_MS;
          const count = Date.UTC(year, index + 1, 1) / DAY_MS - from;
          return (
            <div key={index}>
              <h4>{nameOfMonth(index)}</h4>
              <div className={s.month}>
                {Array.from({ length: count }, (__, offset) => {
                  const day = from + offset;
                  const minutes = minutesOf(day);
                  const key = addDays("1970-01-01", day);
                  const text = `${formatLongDay(key)}: ${minutes ? formatListening(minutes * 60_000) : "no music"}`;
                  return (
                    <button
                      key={key}
                      type="button"
                      style={{
                        gridColumnStart:
                          offset === 0
                            ? ((from + 3 + 7 - getFirstWeekday()) % 7) + 1
                            : undefined,
                        background: `var(--heat-${dayLevel(minutes ?? 0)})`,
                      }}
                      disabled={!minutes}
                      data-outside={minutes === undefined}
                      title={text}
                      aria-label={text}
                      onClick={() => setOpen(key)}
                    />
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
      <HeatKey low="No music" high="Your busiest quarter of days" />
      <DataList
        label="Listening time per year"
        rows={years.map(
          (entry, row) =>
            `${entry}: ${formatListening(weeks[row]!.reduce((sum, value) => sum + value, 0) * 60_000)}`,
        )}
      />
      <DayDialog date={open} onClose={() => setOpen(undefined)} />
    </div>
  );
}

/** Four steps by rank, as in the other heat maps: a few days are very long. */
function levels(values: number[]) {
  const sorted = values.filter((value) => value > 0).sort((a, b) => a - b);
  const limits = [0.25, 0.5, 0.75].map(
    (part) => sorted[Math.floor(sorted.length * part)] ?? 0,
  );
  return (value: number) =>
    value <= 0 ? 0 : 1 + limits.filter((limit) => value > limit).length;
}
