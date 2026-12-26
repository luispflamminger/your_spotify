import { ExpandLess, ExpandMore } from "@mui/icons-material";
import { useState } from "react";
import { useSelector } from "react-redux";

import { PageInterval } from "../../components/IntervalSelector/PageInterval";
import { SongRow } from "../../components/SongRow";
import { api, ListeningSession } from "../../services/apis/api";
import { DateFormatter } from "../../services/date";
import { selectRawIntervalDetail } from "../../services/redux/modules/user/selector";
import {
  Artwork,
  Button,
  Card,
  EmptyState,
  EntityList,
  ErrorState,
  formatListening,
  formatPlural,
  Page,
  Reveal,
  Skeleton,
  useQuery,
} from "../../ui";

import s from "./index.module.css";

const COVER_COUNT = 6;

/** The start of a session is the time of its first play. */
const startOf = (session: ListeningSession) =>
  new Date(session.plays[0]?.played_at ?? 0);

export default function Sessions() {
  const { interval } = useSelector(selectRawIntervalDetail);
  const { start, end } = interval;
  const { data, error, refetch } = useQuery(
    `sessions-${start.getTime()}-${end.getTime()}`,
    () => api.getLongestSessions(start, end),
  );
  const longest = data?.[0]?.sessionLength ?? 0;

  return (
    <Page
      title="Longest sessions"
      description="The times when you did not stop listening"
      actions={<PageInterval />}>
      {error ? (
        <ErrorState what="your sessions" onRetry={refetch} />
      ) : !data ? (
        <Skeleton height={420} />
      ) : data.length === 0 ? (
        <EmptyState title="No sessions in this time range">
          Choose a longer range at the top.
        </EmptyState>
      ) : (
        <ol className={s.sessions}>
          {data.map((session, index) => (
            <li key={startOf(session).getTime()}>
              <Reveal delay={index * 0.04}>
                <Session
                  session={session}
                  share={session.sessionLength / longest}
                />
              </Reveal>
            </li>
          ))}
        </ol>
      )}
    </Page>
  );
}

function Session({
  session,
  share,
}: {
  session: ListeningSession;
  /** Length compared with the longest one. */
  share: number;
}) {
  const [open, setOpen] = useState(false);
  const start = startOf(session);
  const end = new Date(start.getTime() + session.sessionLength);
  // One cover per song. An album that plays as a whole would repeat it.
  const covers = [
    ...new Map(
      Object.values(session.songs)
        .filter((song) => song.images?.[0])
        .map((song) => [song.images![0]!.url, song]),
    ).values(),
  ].slice(0, COVER_COUNT);

  return (
    <Card>
      <div className={s.head}>
        <div>
          <h2>{formatListening(session.sessionLength)}</h2>
          <p>
            {DateFormatter.toDayName(start)}, {DateFormatter.toTime(start)} to{" "}
            {DateFormatter.toTime(end)}
          </p>
        </div>
        <div className={s.covers}>
          {covers.map((song) => (
            <Artwork
              key={song.id}
              images={song.images}
              name={song.name}
              size={56}
            />
          ))}
        </div>
      </div>
      <div className={s.length} aria-hidden>
        <span style={{ transform: `scaleX(${share})` }} />
      </div>
      <Button
        variant="ghost"
        size="sm"
        aria-expanded={open}
        icon={open ? <ExpandLess /> : <ExpandMore />}
        onClick={() => setOpen(!open)}>
        {open
          ? "Hide the songs"
          : `Show ${formatPlural(session.plays.length, "song")}`}
      </Button>
      {open && (
        <EntityList ordered>
          {session.plays.map((play) => {
            const song = session.songs[play.id];
            return (
              song && (
                <SongRow
                  key={play.played_at}
                  song={song}
                  images={song.images}
                  artists={song.artist && [song.artist]}
                  trailing={DateFormatter.toTime(new Date(play.played_at))}
                />
              )
            );
          })}
        </EntityList>
      )}
    </Card>
  );
}
