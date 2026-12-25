import { api } from "../../services/apis/api";
import { DateFormatter } from "../../services/date";
import { Interval } from "../../services/intervals";
import { Bars, formatShare, Section, Skeleton, useQuery } from "../../ui";

/** With fewer plays, the strongest hour is chance. */
const MIN_PLAYS = 20;

/** Shares of the plays per hour of the day. */
export function DayClock({ interval }: { interval: Interval }) {
  const { data } = useQuery(
    `clock-${interval.start.getTime()}-${interval.end.getTime()}`,
    () => api.timePerHourOfDay(interval.start, interval.end),
  );

  const counts = Array.from(
    { length: 24 },
    (_, hour) => data?.find((entry) => entry._id === hour)?.count ?? 0,
  );
  const total = counts.reduce((sum, count) => sum + count, 0);
  const peak = counts.indexOf(Math.max(...counts));

  return (
    <Section
      title="Through the day"
      description={
        total >= MIN_PLAYS
          ? `You listen most around ${DateFormatter.fromNumberToTime(peak)}`
          : undefined
      }>
      {data ? (
        <Bars
          label="Plays per hour of the day"
          height={130}
          data={counts.map((count, hour) => ({
            key: String(hour),
            label: hour % 6 === 0 ? DateFormatter.fromNumberToHour(hour) : "",
            value: count,
            highlighted: hour === peak,
            title: `${DateFormatter.fromNumberToTime(hour)}: ${formatShare(total ? count / total : 0)} of your plays`,
          }))}
        />
      ) : (
        <Skeleton height={150} />
      )}
    </Section>
  );
}
