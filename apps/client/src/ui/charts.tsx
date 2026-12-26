import clsx from "clsx";
import { CSSProperties, PointerEvent, ReactNode, useState } from "react";

import { formatShare } from "./format";

import s from "./charts.module.css";

export interface BarDatum {
  key: string;
  /** Shown below the bar. Leave out to skip labels where space is short. */
  label?: string;
  value: number;
  /** Text of the tooltip, for example "March: 41 h". */
  title: string;
  highlighted?: boolean;
}

interface BarsProps {
  data: BarDatum[];
  height?: number;
  /** Says what the chart shows, for screen readers. */
  label: string;
  onSelect?: (key: string) => void;
}

/**
 * The column under the pointer. One handler for the whole chart, so that thin
 * columns are easy to hit.
 */
function useActiveColumn(count: number) {
  const [active, setActive] = useState<number>();
  function track(event: PointerEvent) {
    const box = event.currentTarget.getBoundingClientRect();
    const index = Math.floor(((event.clientX - box.left) / box.width) * count);
    setActive(Math.min(count - 1, Math.max(0, index)));
  }
  return {
    // The data can become shorter while the pointer stays.
    active: active !== undefined && active < count ? active : undefined,
    handlers: {
      onPointerMove: track,
      onPointerDown: track,
      onPointerLeave: () => setActive(undefined),
    },
  };
}

/** From this number on, a column is thinner than its label. */
const THIN_COLUMNS = 13;

function Labels({ labels }: { labels: (string | undefined)[] }) {
  const areThin = labels.length >= THIN_COLUMNS;
  return labels.some(Boolean) ? (
    <div className={s.labels} aria-hidden>
      {labels.map((label, index) => {
        const left = ((index + 0.5) / labels.length) * 100;
        return (
          <span key={index}>
            {/* The first one starts and the last one ends with the chart. */}
            <span
              style={
                areThin ? { transform: `translateX(${50 - left}%)` } : undefined
              }>
              {label}
            </span>
          </span>
        );
      })}
    </div>
  ) : null;
}

/** Vertical bars of one series. */
export function Bars({ data, height = 160, label, onSelect }: BarsProps) {
  const { active, handlers } = useActiveColumn(data.length);
  const max = Math.max(...data.map((entry) => entry.value), 1);
  const current = active === undefined ? undefined : data[active];

  return (
    <figure className={s.bars} aria-label={label}>
      <div
        className={clsx(s.plot, { [s.selectable!]: onSelect })}
        style={{ height }}
        {...handlers}
        onClick={() => current && onSelect?.(current.key)}>
        {data.map((entry, index) => (
          <div
            key={entry.key}
            className={clsx(s.bar, {
              [s.highlighted!]: entry.highlighted,
              [s.dimmed!]: active !== undefined && active !== index,
              [s.empty!]: entry.value === 0,
            })}
            style={
              {
                "--share": entry.value / max,
                "--index": index / data.length,
              } as CSSProperties
            }
          />
        ))}
        {current && (
          <Tip left={(active! + 0.5) / data.length}>{current.title}</Tip>
        )}
      </div>
      <Labels labels={data.map((entry) => entry.label)} />
      <DataTable rows={data.map((entry) => entry.title)} label={label} />
    </figure>
  );
}

export interface StackColumn {
  key: string;
  label?: string;
  /** Name of the column in the tooltip, for example "March 2026". */
  title: string;
  /** One share (0-1) per series, in the order of `series`. */
  shares: number[];
}

interface StackedBarsProps {
  /** Up to eight names. */
  series: string[];
  data: StackColumn[];
  height?: number;
  label: string;
}

/**
 * Shares of a whole for each column, for example artists per month. The rest of
 * the whole is not drawn, because it can be much larger than all shares.
 */
export function StackedBars({
  series,
  data,
  height = 260,
  label,
}: StackedBarsProps) {
  const { active, handlers } = useActiveColumn(data.length);
  const current = active === undefined ? undefined : data[active];
  const color = (index: number) => `var(--series-${index + 1})`;
  const sumOf = (column: StackColumn) =>
    column.shares.reduce((sum, share) => sum + share, 0);
  const max = Math.max(...data.map(sumOf), Number.MIN_VALUE);
  const percent = formatShare;
  const describe = (column: StackColumn) =>
    series
      .map((name, index) => ({ name, index, share: column.shares[index] ?? 0 }))
      .filter(({ share }) => share > 0)
      .sort((a, b) => b.share - a.share);

  return (
    <figure className={s.bars} aria-label={label}>
      <ul className={s.legend}>
        {series.map((name, index) => (
          <li key={name}>
            <i style={{ background: color(index) }} />
            {name}
          </li>
        ))}
      </ul>
      <div className={s.plot} style={{ height }} {...handlers}>
        <span className={s.max}>{percent(max)}</span>
        {data.map((column, columnIndex) => (
          <div
            key={column.key}
            className={clsx(s.stack, {
              [s.dimmed!]: active !== undefined && active !== columnIndex,
            })}>
            {column.shares
              .map((share, index) => (
                <span
                  key={index}
                  style={{
                    height: `${(share / max) * 100}%`,
                    background: color(index),
                  }}
                />
              ))
              // The first series is at the bottom.
              .reverse()}
          </div>
        ))}
        {current && (
          <Tip left={(active! + 0.5) / data.length}>
            <strong>
              {current.title}: {percent(sumOf(current))}
            </strong>
            {describe(current).map(({ name, index, share }) => (
              <span key={name} className={s.tiprow}>
                <i style={{ background: color(index) }} />
                {name}
                <span>{percent(share)}</span>
              </span>
            ))}
          </Tip>
        )}
      </div>
      <Labels labels={data.map((column) => column.label)} />
      <DataTable
        label={label}
        rows={data.map(
          (column) =>
            `${column.title}: ${
              describe(column)
                .map(({ name, share }) => `${name} ${percent(share)}`)
                .join(", ") || "nothing played"
            }`,
        )}
      />
    </figure>
  );
}

export interface LinePoint {
  key: string;
  label?: string;
  /** Without a value, the line has a gap. */
  value: number | undefined;
  title: string;
}

interface LineProps {
  data: LinePoint[];
  height?: number;
  label: string;
  /** Text for the smallest and the largest value at the side. */
  format: (value: number) => string;
}

/** A value that changes over time and does not start at zero. */
export function Line({ data, height = 160, label, format }: LineProps) {
  const { active, handlers } = useActiveColumn(data.length);
  const current = active === undefined ? undefined : data[active];
  const values = data.flatMap((point) => point.value ?? []);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const xOf = (index: number) => ((index + 0.5) / data.length) * 100;
  const yOf = (value: number) =>
    max === min ? 50 : 92 - ((value - min) / (max - min)) * 84;

  const path = data
    .map(({ value }, index) =>
      value === undefined
        ? ""
        : `${data[index - 1]?.value === undefined ? "M" : "L"}${xOf(index)} ${yOf(value)}`,
    )
    .join("");
  const dots = data.flatMap(({ key, value }, index) =>
    value !== undefined &&
    (index === active ||
      // A single point between two gaps has no line.
      (data[index - 1]?.value === undefined &&
        data[index + 1]?.value === undefined))
      ? { key, left: `${xOf(index)}%`, top: `${yOf(value)}%` }
      : [],
  );

  return (
    <figure className={s.bars} aria-label={label}>
      <div className={s.plot} style={{ height }} {...handlers}>
        {values.length > 0 && (
          <>
            <span className={s.max}>{format(max)}</span>
            {min < max && <span className={s.min}>{format(min)}</span>}
          </>
        )}
        <svg
          className={s.line}
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden>
          <path d={path} />
        </svg>
        {dots.map(({ key, ...place }) => (
          <i key={key} className={s.dot} style={place} />
        ))}
        {current && (
          <Tip left={(active! + 0.5) / data.length}>{current.title}</Tip>
        )}
      </div>
      <Labels labels={data.map((point) => point.label)} />
      <DataTable rows={data.map((point) => point.title)} label={label} />
    </figure>
  );
}

/** Tooltip above a chart, at `left` (0-1) of its width. */
export function Tip({ left, children }: { left: number; children: ReactNode }) {
  return (
    <div
      className={s.tip}
      style={{
        left: `${left * 100}%`,
        transform: `translateX(${-left * 100}%)`,
      }}
      role="status">
      {children}
    </div>
  );
}

/** The same data for screen readers. */
function DataTable({ rows, label }: { rows: string[]; label: string }) {
  return (
    <ul className={s.hidden} aria-label={label}>
      {rows.map((row) => (
        <li key={row}>{row}</li>
      ))}
    </ul>
  );
}

export interface HeatCell {
  key: string;
  value: number;
  title: string;
}

interface HeatGridProps {
  /** Rows of cells. Null leaves a gap, for example before the first day. */
  rows: (HeatCell | null)[][];
  rowLabels?: string[];
  columnLabels?: (string | undefined)[];
  label: string;
  onSelect?: (key: string) => void;
}

/**
 * Cells coloured in four steps by their rank, not by their value: listening
 * is very uneven, and one long day would hide all others.
 */
export function HeatGrid({
  rows,
  rowLabels,
  columnLabels,
  label,
  onSelect,
}: HeatGridProps) {
  const [active, setActive] = useState<{ cell: HeatCell; left: number }>();
  const values = rows
    .flat()
    .map((cell) => cell?.value ?? 0)
    .filter((value) => value > 0)
    .sort((a, b) => a - b);
  const limits = [0.25, 0.5, 0.75].map(
    (part) => values[Math.floor(values.length * part)] ?? 0,
  );
  const level = (value: number) =>
    value <= 0 ? 0 : 1 + limits.filter((limit) => value > limit).length;
  const columns = Math.max(...rows.map((row) => row.length));

  return (
    <figure className={s.heat} aria-label={label}>
      <div
        className={s.heatgrid}
        style={{
          gridTemplateColumns: `${rowLabels ? "auto " : ""}repeat(${columns}, minmax(8px, 1fr))`,
        }}
        onPointerLeave={() => setActive(undefined)}>
        {rows.map((row, rowIndex) => [
          rowLabels && (
            <span key={`label-${rowIndex}`} className={s.rowlabel}>
              {rowLabels[rowIndex]}
            </span>
          ),
          ...Array.from({ length: columns }, (_, index) => {
            const cell = row[index];
            if (!cell) {
              return <span key={`gap-${rowIndex}-${index}`} />;
            }
            return (
              <span
                key={cell.key}
                className={s.cell}
                data-level={level(cell.value)}
                onPointerEnter={() =>
                  setActive({ cell, left: (index + 0.5) / columns })
                }
                onClick={() => onSelect?.(cell.key)}
              />
            );
          }),
        ])}
        {columnLabels && (
          <>
            {rowLabels && <span />}
            {columnLabels.map((text, index) => (
              <span key={index} className={s.columnlabel}>
                {text}
              </span>
            ))}
          </>
        )}
      </div>
      {active && <Tip left={active.left}>{active.cell.title}</Tip>}
      <DataTable
        rows={rows
          .flat()
          .filter((cell) => cell !== null)
          .filter((cell) => cell.value > 0)
          .map((cell) => cell.title)}
        label={label}
      />
    </figure>
  );
}

/** A small line without axes, next to a number. */
export function Sparkline({
  values,
  width = 96,
  height = 28,
}: {
  values: number[];
  width?: number;
  height?: number;
}) {
  const max = Math.max(...values, 1);
  const step = width / Math.max(1, values.length - 1);
  const points = values.map(
    (value, index) =>
      `${(index * step).toFixed(1)},${(height - 2 - (value / max) * (height - 4)).toFixed(1)}`,
  );
  return (
    <svg
      className={s.sparkline}
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      aria-hidden>
      <polyline points={points.join(" ")} />
    </svg>
  );
}
