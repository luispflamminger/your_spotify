import { useState } from "react";

import { RhythmReport, RhythmYear } from "../../services/apis/insights";
import { getWeekdays } from "../../services/locale";
import {
  Bars,
  Chip,
  formatCount,
  formatListening,
  formatPlural,
  formatShare,
  HeatGrid,
  Section,
  Stat,
} from "../../ui";
import { Calendar } from "./Calendar";
import { seriesColor } from "./chartTools";
import { ClockRidges } from "./ClockRidges";
import { formatClock, formatDays, nameOfMonth, nameOfWeekday } from "./dates";
import { describeSeasons, findPeak, getShift } from "./rhythmText";
import { YearLines } from "./simpleCharts";
import { Finding, ReportView } from "./View";

import s from "./Rhythm.module.css";

const MINUTE_MS = 60_000;
const HOURS = Array.from({ length: 24 }, (_, hour) => hour);
/** With fewer months, the chart of the year is almost empty. */
const MIN_SEASONS = 3;
/** Fewer minutes than this per year move by chance. */
const MIN_SHIFT = 20;
/** In this time, nobody has a rhythm yet. */
const NEW_DAYS = 60;

export default function Rhythm() {
  return (
    <ReportView name="rhythm">
      {({ report }) => <RhythmStory report={report} />}
    </ReportView>
  );
}

const addWeeks = (years: RhythmYear[]) =>
  Array.from({ length: 7 * 24 }, (_, hour) =>
    years.reduce((sum, year) => sum + year.week[hour]!, 0),
  );

/** "Busiest: Thursday, 17:00 to 18:00." */
function describePeak(peak: ReturnType<typeof findPeak>) {
  if (!peak) {
    return "No hour stands out.";
  }
  const { weekday, hour } = peak;
  const time = `${formatClock(hour * 60)} to ${formatClock(((hour + 1) % 24) * 60)}`;
  return `Busiest: ${weekday === undefined ? "" : `${nameOfWeekday(weekday)}, `}${time}.`;
}

/**
 * Compares an hour of the week with the average one. Its share of the whole
 * week would say little: that is less than 1% for most of the 168 hours.
 */
export function describeHour(minutes: number, average: number) {
  if (minutes === 0) {
    return "no music";
  }
  const factor = minutes / average;
  const comparison =
    factor < 0.1
      ? "far below your average hour"
      : factor >= 0.95 && factor < 1.05
        ? "like your average hour"
        : `${formatFactor(factor)} times your average hour`;
  return `${formatListening(minutes * MINUTE_MS)}, ${comparison}`;
}

const formatFactor = (factor: number) =>
  factor >= 10 ? formatCount(Math.round(factor)) : factor.toFixed(1);

function RhythmStory({ report }: { report: RhythmReport }) {
  const { years, streaks, seasons } = report;
  const [year, setYear] = useState<number>();
  const chosen = years.filter(
    (entry) => year === undefined || entry.year === year,
  );
  const week = addWeeks(chosen);
  const total = week.reduce((sum, minutes) => sum + minutes, 0);
  const allPeak = findPeak(addWeeks(years));
  const [first, last] = [years[0], years.at(-1)];
  const active = report.days.filter((minutes) => minutes > 0).length;
  const perMonth = seasons.map((value) => (value ?? 0) * 30 * MINUTE_MS);

  return (
    <>
      <div>
        <Finding>
          {first && last ? (
            <>
              {allPeak ? (
                <>
                  Your hour is{" "}
                  <em>
                    {allPeak.weekday !== undefined &&
                      `${nameOfWeekday(allPeak.weekday)} at `}
                    {formatClock(allPeak.hour * 60)}
                  </em>
                  .
                </>
              ) : (
                <>
                  Your music plays <em>around the clock</em>.
                </>
              )}{" "}
              {Math.abs(getShift(first.middle, last.middle)) >= MIN_SHIFT
                ? `The middle of your listening day was at ${formatClock(first.middle)} in ${first.year}; now it is at ${formatClock(last.middle)}.`
                : `The middle of your listening day is at ${formatClock(last.middle)}${first === last ? "" : `, and it has hardly moved since ${first.year}`}.`}
            </>
          ) : report.days.length < NEW_DAYS ? (
            <>Your rhythm needs some more weeks of music.</>
          ) : (
            <>
              There was music on{" "}
              <em>
                {formatCount(active)} of {formatCount(report.days.length)} days
              </em>
              . For a daily rhythm, too few of the plays are from one time zone.
            </>
          )}
        </Finding>
        {years.length > 0 && (
          <Section
            title="Your week"
            description={total > 0 ? describePeak(findPeak(week)) : undefined}>
            {years.length > 1 && (
              <div className={s.years}>
                <Chip
                  selected={year === undefined}
                  onClick={() => setYear(undefined)}>
                  All years
                </Chip>
                {years.map((entry) => (
                  <Chip
                    key={entry.year}
                    selected={entry.year === year}
                    onClick={() => setYear(entry.year)}>
                    {entry.year}
                  </Chip>
                ))}
              </div>
            )}
            <div className={s.week}>
              <HeatGrid
                label="Listening time per weekday and hour"
                rowLabels={getWeekdays().map((day) =>
                  nameOfWeekday(day, "short"),
                )}
                columnLabels={HOURS.map((hour) =>
                  hour % 6 === 0 ? formatClock(hour * 60) : undefined,
                )}
                rows={getWeekdays().map((weekday) =>
                  HOURS.map((hour) => {
                    const minutes = week[weekday * 24 + hour]!;
                    return {
                      key: `${weekday}-${hour}`,
                      value: minutes,
                      title: `${nameOfWeekday(weekday)}, ${formatClock(hour * 60)}: ${describeHour(minutes, total / week.length)}`,
                    };
                  }),
                )}
              />
              <HeatKey low="Quiet hours" high="Your busiest quarter of hours" />
            </div>
          </Section>
        )}
      </div>

      <Section
        title="Every single day"
        description="Tap a day to see what you played.">
        <Calendar firstDay={report.firstDay} days={report.days} />
      </Section>

      <Section title="Streaks">
        <div className={s.stats}>
          <Stat
            size="lg"
            label="Now"
            value={formatPlural(streaks.current?.days ?? 0, "day")}
            detail={
              streaks.current
                ? `Since ${formatDays(streaks.current.from, streaks.current.from)}`
                : "Play one song today to start a new streak"
            }
          />
          <Stat
            size="lg"
            label="Longest"
            value={formatPlural(streaks.longest.days, "day")}
            detail={formatDays(streaks.longest.from, streaks.longest.to)}
          />
          <Stat
            size="lg"
            label="Days with music"
            value={formatShare(active / report.days.length)}
            detail={`${formatCount(active)} of ${formatPlural(report.days.length, "day")}`}
          />
        </div>
      </Section>

      <div className={s.pair}>
        {years.length > 0 && (
          <Section
            title={
              years.length > 1 ? "How your clock moved" : "Through the day"
            }
            description={`Each line is one year, from ${formatClock(report.dayStart * 60)} until the same time on the next day. The dot is the middle: half of the music plays before it. Without plays in other countries, where the clock is different.`}>
            <ClockRidges years={years} dayStart={report.dayStart} />
          </Section>
        )}
        <div className={s.stack}>
          {seasons.filter((value) => value !== null).length >= MIN_SEASONS && (
            <Section title="Seasons" description={describeSeasons(seasons)}>
              <Bars
                label="Average listening time per month of the year"
                height={150}
                data={perMonth.map((ms, index) => ({
                  key: String(index),
                  label: nameOfMonth(index, "narrow"),
                  value: ms,
                  highlighted: ms > 0 && ms === Math.max(...perMonth),
                  title: `${nameOfMonth(index)}: ${seasons[index] === null ? "not known yet" : formatListening(ms)}`,
                }))}
              />
            </Section>
          )}
          {years.length > 1 && (
            <Section
              title="Nights and weekends"
              description={`Share of your listening time. The night is from ${formatClock(23 * 60)} to ${formatClock(5 * 60)}.`}>
              <YearLines
                label="Share of the listening time at night and on weekends per year"
                years={years.map((entry) => entry.year)}
                max={Math.max(
                  0.5,
                  ...years.flatMap((entry) => [
                    entry.weekendShare,
                    entry.nightShare,
                  ]),
                )}
                format={formatShare}
                reference={{ value: 2 / 7, label: "Two of seven days" }}
                series={[
                  {
                    key: "weekend",
                    label: "weekend",
                    color: seriesColor(1),
                    values: years.map((entry) => entry.weekendShare),
                  },
                  {
                    key: "night",
                    label: "night",
                    color: seriesColor(2),
                    values: years.map((entry) => entry.nightShare),
                  },
                ]}
              />
            </Section>
          )}
        </div>
      </div>
    </>
  );
}

/** Explains the colours of a heat map. */
export function HeatKey({ low, high }: { low: string; high: string }) {
  return (
    <div className={s.key}>
      <span>{low}</span>
      {[0, 1, 2, 3, 4].map((level) => (
        <i key={level} style={{ background: `var(--heat-${level})` }} />
      ))}
      <span>{high}</span>
    </div>
  );
}
