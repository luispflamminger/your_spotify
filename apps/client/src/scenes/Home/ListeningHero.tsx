import { api } from "../../services/apis/api";
import { Interval } from "../../services/intervals";
import {
  fillPeriods,
  formatPeriod,
  formatPeriodShort,
  getPreviousInterval,
  isLabelled,
} from "../../services/periods";
import { Timesplit } from "../../services/types";
import {
  Bars,
  CountUp,
  ErrorState,
  formatCount,
  formatDecimal,
  formatListening,
  formatShare,
  Hero,
  Skeleton,
  Stat,
  useQuery,
} from "../../ui";

const HOUR_MS = 3_600_000;

interface ListeningHeroProps {
  interval: Interval;
  /** "week", "month" and so on. */
  unit: string;
  firstListenedAt: string;
}

async function load({ start, end, timesplit }: Interval) {
  const before = getPreviousInterval(start, end);
  const [time, songs, artists, total, totalBefore] = await Promise.all([
    api.timePer(start, end, timesplit),
    api.songsPer(start, end, Timesplit.all),
    api.differentArtistsPer(start, end, Timesplit.all),
    api.timePer(start, end, Timesplit.all),
    api.timePer(before.start, before.end, Timesplit.all),
  ]);
  return {
    data: {
      perPeriod: time.data,
      plays: songs.data[0]?.count ?? 0,
      songs: songs.data[0]?.differents ?? 0,
      artists: artists.data[0]?.differents ?? 0,
      total: total.data[0]?.count ?? 0,
      before: totalBefore.data[0]?.count ?? 0,
    },
  };
}

export function comparison(total: number, before: number, unit: string) {
  if (before === 0) {
    return undefined;
  }
  const change = total / before - 1;
  if (Math.abs(change) < 0.01) {
    return `About as much as in the ${unit} before`;
  }
  return change > 0
    ? `${change >= 0.95 ? `${formatDecimal(change + 1)} times as much as` : `${formatShare(change)} more than`} in the ${unit} before`
    : `${formatShare(-change)} less than in the ${unit} before`;
}

export function ListeningHero({
  interval,
  unit,
  firstListenedAt,
}: ListeningHeroProps) {
  const { data, error, refetch } = useQuery(
    `hero-${interval.start.getTime()}-${interval.end.getTime()}`,
    () => load(interval),
  );

  if (error) {
    return <ErrorState what="your listening time" onRetry={refetch} />;
  }
  if (!data) {
    return <Skeleton height={300} />;
  }

  const { start, end } = interval;
  // If the first play came later, the time before was not silent, but unknown.
  const isComparable =
    new Date(firstListenedAt) <= getPreviousInterval(start, end).start;
  const inHours = data.total >= 10 * HOUR_MS;
  const periods = fillPeriods(data.perPeriod, interval);
  const largest = Math.max(...periods.map(({ entry }) => entry?.count ?? 0));

  return (
    <Hero
      value={
        <CountUp
          value={data.total}
          format={(value) =>
            formatCount(Math.floor(value / (inHours ? HOUR_MS : 60_000)))
          }
        />
      }
      unit={inHours ? "hours of music" : "minutes of music"}
      detail={
        isComparable ? comparison(data.total, data.before, unit) : undefined
      }
      facts={
        <>
          <Stat label="Plays" value={formatCount(data.plays)} />
          <Stat label="Different songs" value={formatCount(data.songs)} />
          <Stat label="Different artists" value={formatCount(data.artists)} />
        </>
      }>
      <Bars
        label="Listening time"
        height={190}
        data={periods.map(({ key, date, entry }, index) => {
          const value = entry?.count ?? 0;
          return {
            key,
            label: isLabelled(index, periods.length)
              ? formatPeriodShort(date, interval.timesplit)
              : "",
            value,
            highlighted: value > 0 && value === largest,
            title: `${formatPeriod(date, interval.timesplit)}: ${formatListening(value)}`,
          };
        })}
      />
    </Hero>
  );
}
