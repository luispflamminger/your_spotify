import { useSelector } from "react-redux";
import { Link } from "react-router-dom";

import { Listening, Rank } from "../../services/apis/api";
import { DateFormatter } from "../../services/date";
import { selectStatMeasurement } from "../../services/redux/modules/user/selector";
import { bestMonth, buildTimeline } from "../../services/timeline";
import {
  Bars,
  CountUp,
  formatCount,
  formatListening,
  formatPlural,
  formatShare,
  Hero,
  Stat,
} from "../../ui";

const HOUR_MS = 3_600_000;

interface ListeningFactsProps {
  listening: Listening;
  rank: Rank | undefined;
  /** "artists", "albums" or "songs", for the place in the ranking. */
  kind: string;
  /** The first and last play are always this song, so do not name it. */
  isSong?: boolean;
}

/** How much, since when and when most: the top of the page of one item. */
export function ListeningFacts({
  listening,
  rank,
  kind,
  isSong,
}: ListeningFactsProps) {
  const metric = useSelector(selectStatMeasurement);
  const { total, months, first, recent } = listening;
  const last = recent[0] ?? first;
  const best = bestMonth(months, metric);
  const firstDate = new Date(first.played_at);
  const inHours = metric === "duration" && total.duration_ms >= HOUR_MS;

  const song = (play: Listening["first"]) =>
    isSong ? (
      DateFormatter.toTime(new Date(play.played_at))
    ) : (
      <Link to={`/song/${play.track.id}`}>{play.track.name}</Link>
    );

  return (
    <Hero
      value={
        metric === "duration" ? (
          <CountUp
            value={total.duration_ms}
            format={(value) =>
              formatCount(Math.round(value / (inHours ? HOUR_MS : 60_000)))
            }
          />
        ) : (
          <CountUp value={total.count} format={formatCount} />
        )
      }
      unit={
        metric === "duration"
          ? `${inHours ? "hours" : "minutes"} of listening`
          : total.count === 1
            ? "play"
            : "plays"
      }
      detail={`${
        metric === "duration"
          ? formatPlural(total.count, "play")
          : formatListening(total.duration_ms)
      } since ${DateFormatter.toMonthStringYear(firstDate)}`}
      facts={
        <>
          {rank && (
            <Stat
              label="Your ranking"
              value={`#${formatCount(rank.rank)}`}
              detail={`of ${formatCount(rank.total)} ${kind}`}
            />
          )}
          {best && total.count > 1 && (
            <Stat
              label="Best month"
              value={DateFormatter.toMonthStringYear(best.date)}
              detail={`${formatShare(best.share)} of all your listening`}
            />
          )}
          <Stat
            label="First play"
            value={DateFormatter.toLongDate(firstDate)}
            detail={song(first)}
          />
          {total.count > 1 && (
            <Stat
              label="Last play"
              value={DateFormatter.toLongDate(new Date(last.played_at))}
              detail={song(last)}
            />
          )}
        </>
      }>
      <Bars
        label="Plays over the whole time"
        height={220}
        data={buildTimeline(months, metric)}
      />
    </Hero>
  );
}
