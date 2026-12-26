import { useState } from "react";
import { Link } from "react-router-dom";

import { insightsApi } from "../../services/apis/insights";
import { useIsGuest } from "../../services/hooks/hooks";
import {
  Artwork,
  formatListening,
  formatPlural,
  LinkButton,
  Section,
  useQuery,
} from "../../ui";
import { DayDialog } from "./DayDialog";

import s from "./HomeTeaser.module.css";

const MAX_YEARS = 6;

/**
 * "On this day": what was played on this date in former years. For the home
 * page, so it shows nothing while it loads and when there is nothing.
 */
export function HomeTeaser() {
  const isGuest = useIsGuest();
  const { data } = useQuery(
    isGuest ? null : "on-this-day",
    insightsApi.onThisDay,
  );
  const [day, setDay] = useState<string>();
  const thisYear = new Date().getFullYear();
  const years = (data?.years ?? [])
    .map((year) => ({
      ...year,
      songs: year.songs.flatMap(({ songId }) => data!.songs[songId] ?? []),
    }))
    .filter(({ songs }) => songs.length > 0)
    .slice(0, MAX_YEARS);
  if (years.length === 0) {
    return null;
  }
  return (
    <Section
      title="On this day"
      actions={
        <LinkButton to="/insights/rhythm" variant="ghost" size="sm">
          All days
        </LinkButton>
      }>
      <ul className={s.years}>
        {years.map(({ year, date, plays, ms, songs }) => (
          <li key={year}>
            <button
              type="button"
              aria-label={`All plays of this day in ${year}`}
              onClick={() => setDay(date)}>
              <Artwork
                images={songs[0]!.images}
                name={songs[0]!.name}
                size="fill"
              />
              {songs.slice(1).map((song) => (
                <Artwork
                  key={song.id}
                  images={song.images}
                  name={song.name}
                  size="fill"
                />
              ))}
            </button>
            <strong>
              {year === thisYear - 1
                ? "A year ago"
                : `${thisYear - year} years ago`}
            </strong>
            <Link to={`/song/${songs[0]!.id}`}>{songs[0]!.name}</Link>
            <span>{songs[0]!.artistName}</span>
            <span>
              {formatPlural(plays, "play")}, {formatListening(ms)}
            </span>
          </li>
        ))}
      </ul>
      <DayDialog date={day} onClose={() => setDay(undefined)} />
    </Section>
  );
}
