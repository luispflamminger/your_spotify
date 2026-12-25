import { Close } from "@mui/icons-material";
import { endOfDay } from "date-fns";
import { useSelector } from "react-redux";
import { useSearchParams } from "react-router-dom";

import { PageInterval } from "../../components/IntervalSelector/PageInterval";
import {
  SelectButton,
  SelectionBar,
  useSelection,
} from "../../components/Selection";
import { SongRow } from "../../components/SongRow";
import { api, History as HistoryPage } from "../../services/apis/api";
import { DateFormatter } from "../../services/date";
import {
  selectRawIntervalDetail,
  selectUser,
} from "../../services/redux/modules/user/selector";
import { formatPlays } from "../../services/timeline";
import {
  Button,
  EmptyState,
  EntityList,
  LoadMore,
  Page,
  Segmented,
  usePages,
} from "../../ui";
import { groupByDay, nextCursor, parseDay } from "./days";

import s from "./index.module.css";

const PAGE_SIZE = 50;
const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;

export default function History() {
  const user = useSelector(selectUser);
  const { interval } = useSelector(selectRawIntervalDetail);
  const [query, setQuery] = useSearchParams();
  const until = query.get("until") ?? "";
  const inRange = query.get("range") === "interval";

  // Also plays that arrive while the page is open.
  const start = inRange ? interval.start : new Date(0);
  const newest = inRange ? interval.end : undefined;
  const jump = until ? endOfDay(parseDay(until)) : undefined;
  const end = jump && (!newest || jump < newest) ? jump : newest;

  const list = usePages<HistoryPage>(
    `${start.getTime()}-${end?.getTime()}`,
    (pages) =>
      api.getHistory({
        start,
        number: PAGE_SIZE,
        timezone,
        ...nextCursor(
          pages.flatMap((page) => page.plays),
          end ?? new Date(),
        ),
      }),
    (page) => page.plays.length < PAGE_SIZE,
  );
  const plays = list.pages.flatMap((page) => page.plays);
  const days = groupByDay(list.pages);
  const selection = useSelection(
    plays.map((play) => ({ key: play._id, songId: play.id })),
  );

  function change(field: string, value: string) {
    if (value) {
      query.set(field, value);
    } else {
      query.delete(field);
    }
    setQuery(query, { replace: true });
    window.scrollTo(0, 0);
  }

  return (
    <Page
      title="History"
      description="Every song you played, newest first"
      toolbar={
        <div className={s.toolbar}>
          <Segmented
            size="sm"
            label="Plays to show"
            value={inRange ? "interval" : "all"}
            onChange={(value) =>
              change("range", value === "interval" ? value : "")
            }
            options={[
              { value: "all", label: "Everything" },
              { value: "interval", label: "Time range" },
            ]}
          />
          {inRange && <PageInterval />}
          <label className={s.jump}>
            Jump to
            <input
              type="date"
              value={until}
              min={user?.firstListenedAt.slice(0, 10)}
              onChange={(event) => change("until", event.target.value)}
            />
          </label>
          {until && (
            <Button
              size="sm"
              variant="ghost"
              icon={<Close />}
              onClick={() => change("until", "")}>
              Back to the newest
            </Button>
          )}
          <SelectButton selection={selection} />
        </div>
      }>
      {list.done && plays.length === 0 ? (
        <EmptyState title="Nothing played here">
          {inRange || until
            ? "Choose another time range or date."
            : "New plays appear about ten minutes after you listen."}
        </EmptyState>
      ) : (
        <div>
          {days.map((day) => (
            <section key={day.id} className={s.day}>
              <header>
                <h2>{dayName(day.id)}</h2>
                {day.total && <span>{formatPlays(day.total)}</span>}
              </header>
              <EntityList>
                {day.plays.map((play) => (
                  <SongRow
                    key={play._id}
                    song={play.track}
                    images={play.track.full_album?.images}
                    artists={play.track.full_artists}
                    album={play.track.full_album}
                    selection={selection.of(play._id)}
                    trailing={DateFormatter.toTime(new Date(play.played_at))}
                  />
                ))}
              </EntityList>
            </section>
          ))}
          <LoadMore list={list} what="your history" />
        </div>
      )}
      <SelectionBar selection={selection} />
    </Page>
  );
}

function dayName(id: string) {
  const day = parseDay(id);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (day.toDateString() === today.toDateString()) {
    return "Today";
  }
  return day.toDateString() === yesterday.toDateString()
    ? "Yesterday"
    : DateFormatter.toDayName(day);
}
