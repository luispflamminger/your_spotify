import { area, curveMonotoneX } from "d3-shape";
import { ReactNode, useRef } from "react";

import { isFullWidth, isInvisible } from "../../services/letters";
import { formatListening } from "../../ui";
import {
  ChartTip,
  DataList,
  TipRow,
  useScrubber,
  useWidth,
} from "./chartTools";
import { addMonths, formatMonth } from "./dates";
import { binsOf, Layer, layOut, Stream } from "./streams";
import { TimeWindow, useTimeZoom } from "./useTimeZoom";

import s from "./River.module.css";

const HOUR_MS = 3_600_000;
const TIP_ROWS = 8;
const MIN_LABEL_HEIGHT = 15;

interface RiverProps {
  label: string;
  /** The largest are drawn, at most `maxStreams` of them. */
  streams: Stream[];
  maxStreams: number;
  firstMonth: string;
  window: TimeWindow;
  monthCount: number;
  onWindow: (window: TimeWindow) => void;
  /** A selected part of the time. The rest steps back. */
  selected?: { from: number; to: number };
  focused?: string;
  /** Drawn above the river, with the same scale. */
  above?: (x: (month: number) => number, width: number) => ReactNode;
  below?: (x: (month: number) => number, width: number) => ReactNode;
}

export function River({
  label,
  streams,
  maxStreams,
  firstMonth,
  window,
  monthCount,
  onWindow,
  selected,
  focused,
  above,
  below,
}: RiverProps) {
  const [box, width] = useWidth();
  const height = width < 600 ? 340 : 440;
  const [from, to] = window;
  const x = (month: number) => ((month - from) / (to - from)) * width;

  const bins = binsOf(
    Math.max(0, Math.floor(from)),
    Math.min(monthCount, Math.ceil(to)),
    Number(firstMonth.slice(5)) - 1,
  );
  const shown = visibleStreams(streams, window, maxStreams);
  const { layers, height: hours } = layOut(shown, bins);
  const scale = niceHours(hours);
  const y = (value: number) => height / 2 - (value / hours) * (height - 24);
  const middle = (bin: number) => x((bins[bin]!.from + bins[bin]!.to) / 2);

  const { index, handlers } = useScrubber(bins.length, (position) => {
    const month = from + (position / width) * (to - from);
    return bins.findIndex((bin) => month < bin.to);
  });
  const svg = useRef<SVGSVGElement>(null);
  useTimeZoom(svg, { width, monthCount, window, onWindow });

  const shape = area<[number, number]>()
    .x((_, bin) => middle(bin))
    .y0(([low]) => y(low))
    .y1(([, high]) => y(high))
    .curve(curveMonotoneX);
  const periodOf = (bin: number) => {
    const { from: start, to: end } = bins[bin]!;
    const first = formatMonth(addMonths(firstMonth, start));
    return end - start > 1
      ? `${first} – ${formatMonth(addMonths(firstMonth, end - 1))}`
      : first;
  };
  const rowsOf = (bin: number) =>
    layers
      .map((layer) => ({ ...layer.stream, hours: layer.values[bin]! }))
      .filter((row) => row.hours >= 0.05)
      .sort((a, b) => b.hours - a.hours)
      .slice(0, TIP_ROWS);

  return (
    <figure className={s.root} ref={box} aria-label={label}>
      {width > 0 && (
        <>
          {above?.(x, width)}
          <svg
            ref={svg}
            className={s.river}
            width={width}
            height={height}
            role="img"
            aria-label={`${label}. Use the arrow keys to read the values.`}
            {...handlers}>
            {yearTicks(firstMonth, window).map(({ month, year }) => (
              <line
                key={year}
                className={s.grid}
                x1={x(month)}
                x2={x(month)}
                y2={height}
              />
            ))}
            {layers.map(({ stream, edges }) => (
              <path
                key={stream.id}
                className={s.stream}
                d={shape(edges) ?? ""}
                style={{ fill: stream.color }}
                data-dimmed={focused !== undefined && focused !== stream.id}
              />
            ))}
            {selected && (
              <>
                <rect
                  className={s.shade}
                  width={Math.max(0, x(selected.from))}
                  height={height}
                />
                <rect
                  className={s.shade}
                  x={x(selected.to + 1)}
                  width={Math.max(0, width - x(selected.to + 1))}
                  height={height}
                />
              </>
            )}
            {placeLabels(layers, middle, y, width).map((text) => (
              <text
                key={text.id}
                className={s.label}
                x={text.x}
                y={text.y}
                style={{ fontSize: text.size }}>
                {text.name}
              </text>
            ))}
            {index !== undefined && (
              <line
                className={s.crosshair}
                x1={middle(index)}
                x2={middle(index)}
                y2={height}
              />
            )}
          </svg>
          {index !== undefined && (
            <ChartTip x={middle(index)} width={width} title={periodOf(index)}>
              {rowsOf(index).map((row) => (
                <TipRow
                  key={row.id}
                  color={row.color}
                  value={formatListening(row.hours * HOUR_MS)}>
                  {row.name}
                </TipRow>
              ))}
              <span className={s.unit}>per month</span>
            </ChartTip>
          )}
          <div className={s.years} aria-hidden>
            {yearTicks(firstMonth, window)
              .filter(({ month }) => x(month) < width - 30)
              .map(({ month, year }) => (
                <span key={year} style={{ left: x(month) }}>
                  {width < 600 && to - from > 60
                    ? `’${String(year).slice(2)}`
                    : year}
                </span>
              ))}
          </div>
          {below?.(x, width)}
          <p className={s.scale}>
            <i style={{ height: ((height - 24) * scale) / hours }} />
            This height is {formatListening(scale * HOUR_MS)} of music per month
          </p>
        </>
      )}
      <DataList
        label={label}
        rows={bins.map(
          (_, bin) =>
            `${periodOf(bin)}: ${rowsOf(bin)
              .map(
                (row) => `${row.name} ${formatListening(row.hours * HOUR_MS)}`,
              )
              .join(", ")}`,
        )}
      />
    </figure>
  );
}

/** The streams that are largest in the visible time. */
export function visibleStreams(
  streams: Stream[],
  [from, to]: TimeWindow,
  count: number,
) {
  const amount = (stream: Stream) =>
    stream.months
      .slice(Math.max(0, Math.floor(from)), Math.ceil(to))
      .reduce((sum, value) => sum + value, 0);
  return streams
    .map((stream) => ({ stream, amount: amount(stream) }))
    .filter((entry) => entry.amount > 0)
    .sort((a, b) => b.amount - a.amount)
    .slice(0, count)
    .map((entry) => entry.stream);
}

const STEPS = [50, 25, 20, 10, 5, 2, 1, 1 / 2, 1 / 6, 1 / 12, 1 / 60];

/** A round number of hours that is a small part of the height. */
export const niceHours = (hours: number) =>
  STEPS.find((step) => step <= hours / 6) ?? STEPS.at(-1)!;

function yearTicks(firstMonth: string, [from, to]: TimeWindow) {
  const [year, month] = firstMonth.split("-").map(Number) as [number, number];
  const ticks: { year: number; month: number }[] = [];
  for (let next = year; ; next += 1) {
    const position = (next - year) * 12 - (month - 1);
    if (position >= to) {
      return ticks;
    }
    if (position >= from) {
      ticks.push({ year: next, month: position });
    }
  }
}

/** About how wide a name is, as a multiple of the font size. */
export const nameWidth = (name: string) =>
  [...name].reduce((sum, character) => {
    if (isInvisible(character)) {
      return sum;
    }
    if (isFullWidth(character)) {
      return sum + 1;
    }
    return sum + (/\p{Lu}/u.test(character) ? 0.68 : 0.55);
  }, 0);

/** Writes each name where its stream is widest, if it fits in there. */
function placeLabels(
  layers: Layer[],
  middle: (bin: number) => number,
  y: (value: number) => number,
  width: number,
) {
  return layers.flatMap(({ stream, edges }) => {
    const heights = edges.map(([low, high]) => y(low) - y(high));
    const peak = heights.indexOf(Math.max(...heights));
    const thickness = heights[peak]!;
    if (thickness < MIN_LABEL_HEIGHT) {
      return [];
    }
    const size = Math.min(22, Math.max(12, thickness * 0.42));
    const half = (nameWidth(stream.name) * size) / 2;
    const center = Math.min(width - half - 4, Math.max(half + 4, middle(peak)));
    const [low, high] = edges[peak]!;
    const line = (y(low) + y(high)) / 2;
    // The whole name must stand on its own stream.
    const fits = edges.every((edge, bin) => {
      const near = Math.abs(middle(bin) - center) < half * 0.8;
      return (
        !near ||
        (y(edge[0]) > line + size * 0.3 && y(edge[1]) < line - size * 0.3)
      );
    });
    return fits && half * 2 < width
      ? [{ id: stream.id, name: stream.name, x: center, y: line, size }]
      : [];
  });
}
