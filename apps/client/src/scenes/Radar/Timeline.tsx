import { Concert, EventMark } from "../../services/apis/radar";
import { ConcertRow } from "./ConcertRow";
import { formatMonth } from "./dates";

import s from "./concerts.module.css";

interface TimelineProps {
  concerts: Concert[];
  /** Of the user's place. */
  country?: string;
  onMark: (concert: Concert, mark: EventMark | null) => void;
}

/** Concerts by month, the next one first. */
export function Timeline({ concerts, country, onMark }: TimelineProps) {
  const months = Map.groupBy(concerts, ({ day }) => day.slice(0, 7));
  return (
    <div className={s.timeline}>
      {[...months].map(([month, inMonth]) => (
        <div key={month} className={s.month}>
          <h3>{formatMonth(`${month}-01`)}</h3>
          <ol>
            {inMonth.map((concert) => (
              <ConcertRow
                key={concert.id}
                concert={concert}
                country={country}
                onMark={(mark) => onMark(concert, mark)}
              />
            ))}
          </ol>
        </div>
      ))}
    </div>
  );
}
