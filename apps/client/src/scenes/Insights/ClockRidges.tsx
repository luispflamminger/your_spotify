import { area, curveBasis } from "d3-shape";

import { RhythmYear } from "../../services/apis/insights";
import { formatShare } from "../../ui";
import {
  ChartTip,
  DataList,
  TipRow,
  useScrubber,
  useWidth,
} from "./chartTools";
import { formatClock } from "./dates";

import s from "./ClockRidges.module.css";

const ROW = 40;
/** A busy hour may reach into the row above. */
const RIDGE = 58;
const LABEL_WIDTH = 40;
const DAY_MINUTES = 24 * 60;

/** One hill per year over the hours of the day, from the hour `dayStart`. */
export function ClockRidges({
  years,
  dayStart,
}: {
  years: RhythmYear[];
  dayStart: number;
}) {
  const hours = Array.from(
    { length: 24 },
    (_, index) => (index + dayStart) % 24,
  );
  /** How much of the day has passed, from 0 to 1. */
  const dayPart = (minute: number) =>
    ((minute - dayStart * 60 + DAY_MINUTES) % DAY_MINUTES) / DAY_MINUTES;
  const [box, width] = useWidth();
  const inner = width - LABEL_WIDTH;
  const height = years.length * ROW + RIDGE - ROW + 4;
  const rows = years.map(({ year, week, middle }) => {
    const total = week.reduce((sum, minutes) => sum + minutes, 0) || 1;
    return {
      year,
      middle,
      shares: hours.map(
        (hour) =>
          week.reduce(
            (sum, minutes, index) =>
              index % 24 === hour ? sum + minutes : sum,
            0,
          ) / total,
      ),
    };
  });
  const max = Math.max(...rows.flatMap(({ shares }) => shares), 0.01);
  const x = (index: number) => LABEL_WIDTH + ((index + 0.5) / 24) * inner;
  const { index, handlers } = useScrubber(
    24,
    (position) => ((position - LABEL_WIDTH) / inner) * 24 - 0.5,
  );
  const shape = area<number>()
    .x((_, hour) => x(hour))
    .y0(0)
    .y1((share) => (-share / max) * RIDGE)
    .curve(curveBasis);
  return (
    <figure className={s.root} ref={box}>
      {width > 0 && (
        <>
          <svg
            width={width}
            height={height}
            role="img"
            aria-label="Share of the listening time per hour in each year"
            {...handlers}>
            {rows.map(({ year, shares }, row) => (
              <g key={year} transform={`translate(0 ${RIDGE + row * ROW})`}>
                <path className={s.hill} d={shape(shares) ?? ""} />
                <line className={s.base} x1={LABEL_WIDTH} x2={width} />
                <text className={s.year} y={-4}>
                  {year}
                </text>
              </g>
            ))}
            {/* After all hills, because each hill reaches into the row above. */}
            {rows.map(({ year, middle }, row) => (
              <circle
                key={year}
                className={s.middle}
                cx={LABEL_WIDTH + dayPart(middle) * inner}
                cy={RIDGE + row * ROW}
                r={5}
              />
            ))}
            {index !== undefined && (
              <line
                className={s.crosshair}
                x1={x(index)}
                x2={x(index)}
                y2={height}
              />
            )}
          </svg>
          {index !== undefined && (
            <ChartTip
              x={x(index)}
              width={width}
              title={`${formatClock(hours[index]! * 60)} – ${formatClock(((hours[index]! + 1) % 24) * 60)}`}>
              {rows.map(({ year, shares }) => (
                <TipRow key={year} value={formatShare(shares[index]!)}>
                  {year}
                </TipRow>
              ))}
            </ChartTip>
          )}
          <div
            className={s.hours}
            style={{ marginLeft: LABEL_WIDTH }}
            aria-hidden>
            {[0, 6, 12, 18, 24].map((passed) => (
              <span key={passed}>
                {formatClock(((dayStart + passed) % 24) * 60)}
              </span>
            ))}
          </div>
        </>
      )}
      <DataList
        label="Middle of the listening day per year"
        rows={rows.map(({ year, middle }) => `${year}: ${formatClock(middle)}`)}
      />
    </figure>
  );
}
