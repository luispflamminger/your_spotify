import { api } from "../../services/apis/api";
import { Interval } from "../../services/intervals";
import {
  fillPeriods,
  formatPeriodShort,
  isLabelled,
} from "../../services/periods";
import { DateId } from "../../services/types";
import { formatShare, Line, Section, useQuery } from "../../ui";
import { ChartState, intervalKey, periodTitle } from "./ChartState";

interface Value {
  _id: DateId | null;
  value: number;
  /** Plays in the period, the weight for the average of all. */
  count: number;
}

interface ValueOverTimeProps {
  interval: Interval;
  label: string;
  entries: Value[];
  format: (value: number) => string;
}

function ValueOverTime({
  interval,
  label,
  entries,
  format,
}: ValueOverTimeProps) {
  const periods = fillPeriods(entries, interval);
  return (
    <Line
      label={label}
      height={180}
      format={format}
      data={periods.map(({ key, date, entry }, index) => ({
        key,
        label: isLabelled(index, periods.length)
          ? formatPeriodShort(date, interval.timesplit)
          : "",
        value: entry?.value,
        title: `${periodTitle(date, interval)}: ${entry ? format(entry.value) : "nothing played"}`,
      }))}
    />
  );
}

function average(entries: Value[] | undefined) {
  const count = entries?.reduce((sum, entry) => sum + entry.count, 0) ?? 0;
  return entries && count > 0
    ? entries.reduce((sum, entry) => sum + entry.value * entry.count, 0) / count
    : undefined;
}

/** How old the music is. */
export function ReleaseYears({ interval }: { interval: Interval }) {
  const query = useQuery(intervalKey(interval), async () => {
    const { data } = await api.albumDateRatio(
      interval.start,
      interval.end,
      interval.timesplit,
    );
    return {
      data: data.map(
        ({ _id, totalYear, count }): Value => ({
          _id,
          value: totalYear,
          count,
        }),
      ),
    };
  });
  const year = average(query.data);
  return (
    <Section
      title="How new your music is"
      description={
        year
          ? `On average, your music was released in ${Math.round(year)}`
          : undefined
      }>
      <ChartState query={query} what="the release years">
        {(entries) => (
          <ValueOverTime
            interval={interval}
            label="Average year of release of the albums you play"
            entries={entries}
            format={(value) => value.toFixed(1)}
          />
        )}
      </ChartState>
    </Section>
  );
}

/** How often more than one artist is on a song. */
export function Collaborations({ interval }: { interval: Interval }) {
  const query = useQuery(intervalKey(interval), async () => {
    const { data } = await api.featRatio(
      interval.start,
      interval.end,
      interval.timesplit,
    );
    return {
      data: data.map(
        (entry): Value => ({
          _id: entry._id,
          value: entry.count > 0 ? 1 - entry[1] / entry.count : 0,
          count: entry.count,
        }),
      ),
    };
  });
  const share = average(query.data);
  return (
    <Section
      title="Songs with guests"
      description={
        share !== undefined
          ? `${formatShare(share)} of the songs you play have more than one artist`
          : undefined
      }>
      <ChartState query={query} what="the collaborations">
        {(entries) => (
          <ValueOverTime
            interval={interval}
            label="Share of plays of songs with more than one artist"
            entries={entries}
            format={formatShare}
          />
        )}
      </ChartState>
    </Section>
  );
}
