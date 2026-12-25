import { stack, stackOffsetSilhouette, stackOrderInsideOut } from "d3-shape";

import { seriesColor } from "./chartTools";

export interface Stream {
  id: string;
  name: string;
  color: string;
  /** Minutes per month. */
  months: number[];
}

const SLOTS = 8;
/** The part of its time that a stream may share with its own colour. */
const MAX_OVERLAP = 0.9;

/**
 * Gives each artist one of the eight colours, for good. There are more
 * artists than colours, so some share one. Like on a map of countries, these
 * are the ones that were hardly ever played at the same time, and the names
 * stand in the river. An artist without such a place gets no colour: nobody
 * could tell the two streams apart.
 */
export function assignColors(streams: { id: string; months: number[] }[]) {
  const colors = new Map<string, string>();
  const used = Array.from({ length: SLOTS }, (): number[] => []);
  const overlap = (a: number[], b: number[]) =>
    a.reduce((sum, value, index) => {
      // Neighbours in time touch each other too.
      const near = Math.max(
        b[index - 1] ?? 0,
        b[index] ?? 0,
        b[index + 1] ?? 0,
      );
      return sum + Math.min(value, near);
    }, 0);
  for (const { id, months } of streams) {
    const costs = used.map((slot) => overlap(months, slot));
    const cost = Math.min(...costs);
    const time = months.reduce((sum, value) => sum + value, 0);
    if (cost > MAX_OVERLAP * time) {
      continue;
    }
    const best = costs.indexOf(cost);
    used[best] = months.map(
      (value, index) => value + (used[best]![index] ?? 0),
    );
    colors.set(id, seriesColor(best + 1));
  }
  return colors;
}

export interface Bin {
  /** First month and the one after the last. */
  from: number;
  to: number;
}

const MONTHLY_LIMIT = 40;

/** Months for a short range, quarters for a long one. */
export function binsOf(from: number, to: number, monthOfYear: number): Bin[] {
  const size = to - from > MONTHLY_LIMIT ? 3 : 1;
  const bins: Bin[] = [];
  // Quarters start in January, April, July and October.
  const offset = size === 3 ? (monthOfYear + from) % 3 : 0;
  for (let start = from - offset; start < to; start += size) {
    bins.push({ from: Math.max(from, start), to: Math.min(to, start + size) });
  }
  return bins;
}

/** Average hours per month in a bin, comparable between months and quarters. */
export const hoursIn = (months: number[], { from, to }: Bin) => {
  let sum = 0;
  for (let index = from; index < to; index += 1) {
    sum += months[index] ?? 0;
  }
  return sum / 60 / (to - from);
};

export interface Layer {
  stream: Stream;
  /** Lower and upper edge per bin. */
  edges: [number, number][];
  values: number[];
}

/** Stacks the streams around a middle line. */
export function layOut(streams: Stream[], bins: Bin[]) {
  const values = streams.map((stream) =>
    bins.map((bin) => hoursIn(stream.months, bin)),
  );
  const layers = stack<number, number>()
    .keys(streams.map((_, index) => index))
    .value((bin, stream) => values[stream]![bin]!)
    .order(stackOrderInsideOut)
    .offset(stackOffsetSilhouette)(bins.map((_, index) => index));
  const height = Math.max(
    1,
    ...bins.map((_, bin) => values.reduce((sum, list) => sum + list[bin]!, 0)),
  );
  return {
    height,
    layers: layers.map(
      (layer): Layer => ({
        stream: streams[layer.key]!,
        values: values[layer.key]!,
        edges: layer.map(([low, high]) => [low, high]),
      }),
    ),
  };
}
