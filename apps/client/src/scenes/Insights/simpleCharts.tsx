import {
  ChartTip,
  DataList,
  Legend,
  TipRow,
  useScrubber,
  useWidth,
} from "./chartTools";

import s from "./simpleCharts.module.css";

export interface Series {
  key: string;
  label: string;
  color: string;
}

interface StackProps {
  label: string;
  series: Series[];
  /** Series that are missing in `values` are zero. */
  data: {
    key: string;
    title: string;
    /** Below the column. Leave out where space is short. */
    tick?: string;
    values: Partial<Record<string, number>>;
    /** Shown in the tooltip instead of the values. */
    note?: string;
  }[];
  format: (value: number) => string;
  /** Height of the chart in units of the values. The largest column if not set. */
  max?: number;
  height?: number;
}

/** Columns that are divided into the parts of a whole. */
export function StackedColumns({
  label,
  series,
  data,
  format,
  max = Math.max(...data.map(({ values }) => sum(values)), 1),
  height = 200,
}: StackProps) {
  const [box, width] = useWidth();
  const step = width / data.length;
  const gap = step > 10 ? Math.min(12, step * 0.25) : 1;
  const { index, handlers } = useScrubber(data.length, (x) => x / step - 0.5);
  const current = index === undefined ? undefined : data[index]!;
  return (
    <figure className={s.root} ref={box} aria-label={label}>
      {series.length > 1 && (
        <div className={s.legend}>
          <Legend items={series} />
        </div>
      )}
      <div className={s.plot}>
        <svg
          width={width}
          height={height}
          role="img"
          aria-label={label}
          {...handlers}>
          <line
            className={s.axis}
            x2={width}
            y1={height - 0.5}
            y2={height - 0.5}
          />
          {width > 0 &&
            data.map(({ key, values }, column) => {
              let top = height - 1;
              return (
                <g
                  key={key}
                  opacity={index === undefined || index === column ? 1 : 0.45}>
                  {series.map((entry) => {
                    const size =
                      ((values[entry.key] ?? 0) / max) * (height - 2);
                    top -= size;
                    return (
                      size > 0 && (
                        <rect
                          key={entry.key}
                          x={column * step + gap / 2}
                          width={Math.max(1, step - gap)}
                          y={top}
                          height={Math.max(0.5, size - (size > 4 ? 1.5 : 0))}
                          rx={size > 4 && step > 8 ? 2 : 0}
                          style={{ fill: entry.color }}
                        />
                      )
                    );
                  })}
                </g>
              );
            })}
        </svg>
        {current && (
          <ChartTip
            x={(index! + 0.5) * step}
            width={width}
            title={current.title}>
            {current.note ??
              series
                .filter(({ key }) => (current.values[key] ?? 0) > 0)
                .map(({ key, label: name, color }) => (
                  <TipRow
                    key={key}
                    color={series.length > 1 ? color : undefined}
                    value={format(current.values[key]!)}>
                    {name}
                  </TipRow>
                ))}
          </ChartTip>
        )}
      </div>
      <Ticks ticks={data.map(({ tick }) => tick)} />
      <DataList
        label={label}
        rows={data.map(
          ({ title, values, note }) =>
            `${title}: ${note ?? series.map(({ key, label: name }) => `${name} ${format(values[key] ?? 0)}`).join(", ")}`,
        )}
      />
    </figure>
  );
}

const sum = (values: Partial<Record<string, number>>) =>
  Object.values(values).reduce<number>(
    (total, value) => total + (value ?? 0),
    0,
  );

function Ticks({ ticks }: { ticks: (string | undefined)[] }) {
  return (
    <div className={s.ticks} aria-hidden>
      {ticks.map(
        (tick, index) =>
          tick && (
            <span
              key={index}
              style={{ left: `${((index + 0.5) / ticks.length) * 100}%` }}>
              {tick}
            </span>
          ),
      )}
    </div>
  );
}

interface LinesProps {
  label: string;
  years: number[];
  series: (Series & { values: (number | null)[] })[];
  format: (value: number) => string;
  max: number;
  /** A level to compare with, for example what chance would give. */
  reference?: { value: number; label: string };
  height?: number;
}

/** One value per year. The names stand at the ends of the lines. */
export function YearLines({
  label,
  years,
  series,
  format,
  max,
  reference,
  height = 190,
}: LinesProps) {
  const [box, width] = useWidth();
  const right = 92;
  const inner = Math.max(0, width - right - 8);
  const x = (index: number) =>
    8 + (index / Math.max(1, years.length - 1)) * inner;
  const y = (value: number) => height - 8 - (value / max) * (height - 24);
  const { index, handlers } = useScrubber(
    years.length,
    (position) => ((position - 8) / inner) * (years.length - 1),
  );
  const ends = spread(
    series.map(({ values }) =>
      y(values.findLast((value) => value !== null) ?? 0),
    ),
  );
  return (
    <figure className={s.root} ref={box} aria-label={label}>
      <div className={s.plot}>
        <svg
          width={width}
          height={height}
          role="img"
          aria-label={label}
          {...handlers}>
          <line
            className={s.axis}
            x2={x(years.length - 1)}
            y1={y(0)}
            y2={y(0)}
          />
          {reference && width > 0 && (
            <>
              <line
                className={s.reference}
                x2={x(years.length - 1)}
                y1={y(reference.value)}
                y2={y(reference.value)}
              />
              <text className={s.note} x={8} y={y(reference.value) + 14}>
                {reference.label}
              </text>
            </>
          )}
          {width > 0 &&
            series.map(({ key, color, values, label: name }, line) => {
              const points = values.flatMap((value, position) =>
                value === null ? [] : [[x(position), y(value)] as const],
              );
              const last = points.at(-1);
              return (
                last && (
                  <g key={key}>
                    <polyline
                      className={s.line}
                      points={points.map((point) => point.join(",")).join(" ")}
                      style={{ stroke: color }}
                    />
                    <circle
                      className={s.dot}
                      cx={last[0]}
                      cy={last[1]}
                      r={4.5}
                      style={{ fill: color }}
                    />
                    <text
                      className={s.end}
                      x={last[0] + 10}
                      y={ends[line]! + 4}>
                      <tspan className={s.value}>
                        {format(values.findLast((value) => value !== null)!)}
                      </tspan>{" "}
                      {name}
                    </text>
                  </g>
                )
              );
            })}
          {index !== undefined && (
            <line
              className={s.crosshair}
              x1={x(index)}
              x2={x(index)}
              y2={height - 8}
            />
          )}
        </svg>
        {index !== undefined && (
          <ChartTip x={x(index)} width={width} title={years[index]}>
            {series.map(({ key, color, label: name, values }) => (
              <TipRow
                key={key}
                color={series.length > 1 ? color : undefined}
                value={
                  values[index] === null ? "unknown" : format(values[index]!)
                }>
                {name}
              </TipRow>
            ))}
          </ChartTip>
        )}
      </div>
      <div
        className={s.yearticks}
        style={{ width: x(years.length - 1) }}
        aria-hidden>
        <span>{years[0]}</span>
        <span>{years.at(-1)}</span>
      </div>
      <DataList
        label={label}
        rows={years.map(
          (year, position) =>
            `${year}: ${series
              .map(
                ({ label: name, values }) =>
                  `${name} ${values[position] === null ? "unknown" : format(values[position]!)}`,
              )
              .join(", ")}`,
        )}
      />
    </figure>
  );
}

/** Moves labels apart that would overlap. */
function spread(positions: number[]) {
  const order = positions
    .map((_, index) => index)
    .sort((a, b) => positions[a]! - positions[b]!);
  const result = [...positions];
  for (const [rank, index] of order.entries()) {
    const above = order[rank - 1];
    if (above !== undefined) {
      result[index] = Math.max(result[index]!, result[above]! + 18);
    }
  }
  return result;
}
