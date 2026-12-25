import { ReactNode } from "react";

import { Interval } from "../../services/intervals";
import { formatPeriod } from "../../services/periods";
import { Timesplit } from "../../services/types";
import { EmptyState, ErrorState, Skeleton } from "../../ui";

/** What one bar or point of a chart stands for, for example "month". */
export const periodName = (interval: Interval) =>
  interval.timesplit === Timesplit.all ? "day" : interval.timesplit;

export const intervalKey = ({ start, end }: Interval) =>
  `${start.getTime()}-${end.getTime()}`;

export const periodTitle = (date: Date, interval: Interval) =>
  formatPeriod(date, interval.timesplit);

interface ChartStateProps<T> {
  query: {
    data: T[] | undefined;
    error: Error | undefined;
    refetch: () => void;
  };
  what: string;
  height?: number;
  children: (data: T[]) => ReactNode;
}

/** Loading, failed, empty, or the chart. */
export function ChartState<T>({
  query: { data, error, refetch },
  what,
  height = 200,
  children,
}: ChartStateProps<T>) {
  if (error) {
    return <ErrorState what={what} onRetry={refetch} />;
  }
  if (!data) {
    return <Skeleton height={height} />;
  }
  return data.length === 0 ? (
    <EmptyState title="Nothing played in this time range" />
  ) : (
    children(data)
  );
}
