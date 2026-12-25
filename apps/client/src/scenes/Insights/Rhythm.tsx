import { useState } from "react";

import { RhythmReport, RhythmYear } from "../../services/apis/insights";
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
import { formatClock, formatDays, MONTHS, WEEKDAYS } from "./dates";
import { YearLines } from "./simpleCharts";
import { Finding, ReportView } from "./View";

import s from "./Rhythm.module.css";

const MINUTE_MS = 60_000;
const HOURS = Array.from({ length: 24 }, (_, hour) => hour);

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

const indexOfMax = (values: number[]) => values.indexOf(Math.max(...values));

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
  const peak = indexOfMax(week);
  const allWeeks = addWeeks(years);
  const allPeak = indexOfMax(allWeeks);
  const [first, last] = [years[0], years.at(-1)];
  // The middle of the day moves by some minutes in each year.
  const moved = first && last ? last.middle - first.middle : 0;

  const season = seasons.map((value) => value ?? 0);
  const topMonth = indexOfMax(season);
  const quietMonth = season.indexOf(
    Math.min(...season.filter((value) => value > 0)),
  );

  return (
    <>
      <div>
        <Finding>
          {first && last ? (
            <>
              Your hour is{" "}
              <em>
                {WEEKDAYS[Math.floor(allPeak / 24)]} at {allPeak % 24}:00
              </em>
              .{" "}
              {Math.abs(moved) >= 20
                ? `The middle of your listening day was at ${formatClock(first.middle)} in ${first.year}; now it is at ${formatClock(last.middle)}.`
                : `The middle of your listening day is at ${formatClock(last.middle)}, and it has hardly moved since ${first.year}.`}
            </>
          ) : (
            <>Your rhythm needs some more weeks of music.</>
          )}
        </Finding>
        {years.length > 0 && (
          <Section
            title="Your week"
            description={
              total > 0
                ? `Most music plays on ${WEEKDAYS[Math.floor(peak / 24)]}s from ${peak % 24}:00 to ${(peak % 24) + 1}:00.`
                : undefined
            }>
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
                rowLabels={WEEKDAYS.map((day) => day.slice(0, 2))}
                columnLabels={HOURS.map((hour) =>
                  hour % 6 === 0 ? `${hour}:00` : undefined,
                )}
                rows={WEEKDAYS.map((day, weekday) =>
                  HOURS.map((hour) => {
                    const minutes = week[weekday * 24 + hour]!;
                    return {
                      key: `${weekday}-${hour}`,
                      value: minutes,
                      title: `${day} ${hour}:00: ${describeHour(minutes, total / week.length)}`,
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
                ? `In a row since ${formatDays(streaks.current.from, streaks.current.from)}`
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
            value={formatShare(
              report.days.filter((minutes) => minutes > 0).length /
                report.days.length,
            )}
            detail={`${formatCount(report.days.filter((minutes) => minutes > 0).length)} of ${formatCount(report.days.length)} days`}
          />
        </div>
      </Section>

      <div className={s.pair}>
        <Section
          title="How your clock moved"
          description="Each line is one year, from 5 in the morning until 5 in the next. The dot is the middle: half of the music plays before it. Without plays in other countries, where the clock is different.">
          <ClockRidges years={years} />
        </Section>
        <div className={s.stack}>
          <Section
            title="Seasons"
            description={
              topMonth === quietMonth
                ? undefined
                : `${MONTHS[topMonth]} has the most music, with ${formatListening(season[topMonth]! * MINUTE_MS)} per day. ${MONTHS[quietMonth]} has the least, with ${formatListening(season[quietMonth]! * MINUTE_MS)}.`
            }>
            <Bars
              label="Average listening time per day and month"
              height={150}
              data={MONTHS.map((month, index) => ({
                key: month,
                label: month.slice(0, 3),
                value: season[index]!,
                highlighted: index === topMonth,
                title: `${month}: ${formatListening(season[index]! * MINUTE_MS)} per day`,
              }))}
            />
          </Section>
          <Section
            title="Nights and weekends"
            description="Share of your listening time.">
            <YearLines
              label="Share of the listening time at night and on weekends per year"
              years={years.map((entry) => entry.year)}
              max={Math.max(0.5, ...years.map((entry) => entry.weekendShare))}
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
                  label: "23 – 5 h",
                  color: seriesColor(2),
                  values: years.map((entry) => entry.nightShare),
                },
              ]}
            />
          </Section>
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
