import { api } from "../../services/apis/api";
import { Interval } from "../../services/intervals";
import {
  buildXYData,
  formatDateWithPrecisionToSimpleString,
  formatDateWithPrecisionToString,
  getLastPeriod,
} from "../../services/stats";
import { DateId, Timesplit } from "../../services/types";
import {
  Bars,
  CountUp,
  ErrorState,
  formatCount,
  formatListening,
  formatShare,
  Skeleton,
  Stat,
  useQuery,
} from "../../ui";

import s from "./index.module.css";

const HOUR_MS = 3_600_000;

interface ListeningHeroProps {
  interval: Interval;
  /** "week", "month" and so on. */
  unit: string;
}

async function load({ start, end, timesplit }: Interval) {
  const before = getLastPeriod(start, end);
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

function comparison(total: number, before: number, unit: string) {
  if (before === 0) {
    return undefined;
  }
  const change = total / before - 1;
  if (Math.abs(change) < 0.01) {
    return `About as much as in the ${unit} before`;
  }
  return change > 0
    ? `${change >= 0.95 ? `${Number((change + 1).toFixed(1))} times as much as` : `${formatShare(change)} more than`} in the ${unit} before`
    : `${formatShare(-change)} less than in the ${unit} before`;
}

export function ListeningHero({ interval, unit }: ListeningHeroProps) {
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

  const inHours = data.total >= 10 * HOUR_MS;
  const points = buildXYData(
    data.perPeriod.map((entry) => ({
      _id: entry._id as DateId,
      value: entry.count,
    })),
    interval.start,
    interval.end,
  );
  // About six labels fit on a phone.
  const labelEvery = Math.ceil(points.length / 6);
  const largest = Math.max(...points.map((point) => point.y));

  return (
    <section className={s.hero}>
      <div>
        <p className={s.herovalue}>
          <CountUp
            value={data.total}
            format={(value) =>
              inHours
                ? formatCount(Math.floor(value / HOUR_MS))
                : formatCount(Math.floor(value / 60_000))
            }
          />{" "}
          <span>{inHours ? "hours of music" : "minutes of music"}</span>
        </p>
        <p className={s.comparison}>
          {comparison(data.total, data.before, unit)}
        </p>
        <div className={s.facts}>
          <Stat label="Plays" value={formatCount(data.plays)} />
          <Stat label="Different songs" value={formatCount(data.songs)} />
          <Stat label="Different artists" value={formatCount(data.artists)} />
        </div>
      </div>
      <Bars
        label="Listening time"
        height={190}
        data={points.map((point, index) => ({
          key: String(point.x),
          label:
            index % labelEvery === 0
              ? formatDateWithPrecisionToSimpleString(point.dateWithPrecision)
              : "",
          value: point.y,
          highlighted: point.y === largest,
          title: `${formatDateWithPrecisionToString(point.dateWithPrecision)}: ${formatListening(point.y)}`,
        }))}
      />
    </section>
  );
}
