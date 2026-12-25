import { Listening } from "../../services/apis/api";
import { DateFormatter } from "../../services/date";
import { EntityList, formatRelative, Section } from "../../ui";
import { SongRow } from "../SongRow";

import s from "./index.module.css";

interface RecentPlaysProps {
  listening: Listening;
  /** All plays are of the same song: show only the times. */
  isSong?: boolean;
}

export function RecentPlays({ listening, isSong }: RecentPlaysProps) {
  return (
    <Section title="Recent plays">
      {isSong ? (
        <ul className={s.times}>
          {listening.recent.map((play) => (
            <li key={play._id}>
              <span>
                {DateFormatter.toDayName(new Date(play.played_at))},{" "}
                {DateFormatter.toTime(new Date(play.played_at))}
              </span>
              <span>{formatRelative(play.played_at)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <EntityList>
          {listening.recent.map((play) => (
            <SongRow
              key={play._id}
              song={play.track}
              images={play.track.full_album?.images}
              artists={play.track.full_artists}
              trailing={formatRelative(play.played_at)}
            />
          ))}
        </EntityList>
      )}
    </Section>
  );
}
