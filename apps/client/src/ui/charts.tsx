import clsx from "clsx";
import {
  CSSProperties,
  PointerEvent,
  ReactNode,
  useRef,
  useState,
} from "react";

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

/** Vertical bars of one series. Use Recharts for anything more complex. */
export function Bars({ data, height = 160, label, onSelect }: BarsProps) {
  const [active, setActive] = useState<number>();
  const ref = useRef<HTMLDivElement>(null);
  const max = Math.max(...data.map((entry) => entry.value), 1);
  const current = active === undefined ? undefined : data[active];

  // One handler for the whole chart, so that thin bars are easy to hit.
  function track(event: PointerEvent) {
    const box = ref.current!.getBoundingClientRect();
    const index = Math.floor(
      ((event.clientX - box.left) / box.width) * data.length,
    );
    setActive(Math.min(data.length - 1, Math.max(0, index)));
  }

  return (
    <figure className={s.bars} aria-label={label}>
      <div
        ref={ref}
        className={s.plot}
        style={{ height }}
        onPointerMove={track}
        onPointerDown={track}
        onPointerLeave={() => setActive(undefined)}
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
      {data.some((entry) => entry.label) && (
        <div className={s.labels} aria-hidden>
          {data.map((entry) => (
            <span key={entry.key}>{entry.label}</span>
          ))}
        </div>
      )}
      <DataTable rows={data.map((entry) => entry.title)} label={label} />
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
