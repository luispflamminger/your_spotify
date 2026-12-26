import {
  CalendarMonthOutlined,
  Check,
  OpenInNew,
  StarBorder,
  Star,
  VisibilityOffOutlined,
} from "@mui/icons-material";
import clsx from "clsx";
import { Fragment } from "react";
import { Link } from "react-router-dom";

import {
  Concert,
  EventMark,
  getConcertCalendarUrl,
} from "../../services/apis/radar";
import { Artwork, Button, Chip, LinkButton } from "../../ui";
import { getFacts, getNotice, getTicketText } from "./concertText";
import { formatDay, getDayOfMonth, getWeekday } from "./dates";

import s from "./concerts.module.css";

const MAX_NAMES = 6;
const MAX_REASONS = 2;

function ArtistName({ name, artistId }: { name: string; artistId?: string }) {
  return artistId ? <Link to={`/artist/${artistId}`}>{name}</Link> : name;
}

/** Everybody who is not in the title. */
function LineUp({ concert }: { concert: Concert }) {
  const title = concert.title.toLowerCase();
  const names = concert.artists.filter(
    ({ name }) => !title.includes(name.toLowerCase()),
  );
  if (names.length === 0) {
    return null;
  }
  const more = names.length - MAX_NAMES;
  return (
    <p className={s.lineup}>
      {"With "}
      {names.slice(0, MAX_NAMES).map((artist, index) => (
        <Fragment key={artist.name}>
          {index > 0 && ", "}
          <ArtistName {...artist} />
        </Fragment>
      ))}
      {more > 0 && ` and ${more} more`}
    </p>
  );
}

interface ConcertRowProps {
  concert: Concert;
  country?: string;
  onMark: (mark: EventMark | null) => void;
}

export function ConcertRow({ concert, country, onMark }: ConcertRowProps) {
  const notice = getNotice(concert);
  const [reason] = concert.reasons;
  const picture = (
    <Artwork
      images={concert.images}
      name={reason?.artist ?? concert.title}
      round
      size="fill"
    />
  );
  const toggle = (mark: EventMark) =>
    onMark(concert.mark === mark ? null : mark);
  return (
    <li
      className={clsx(s.concert, { [s.off!]: concert.status !== "scheduled" })}>
      <time dateTime={concert.day} className={s.date}>
        <span>{getWeekday(concert.day)}</span>
        <strong>{getDayOfMonth(concert.day)}</strong>
      </time>
      <div className={s.picture}>
        {reason?.artistId ? (
          <Link to={`/artist/${reason.artistId}`} aria-label={reason.artist}>
            {picture}
          </Link>
        ) : (
          picture
        )}
      </div>
      <div className={s.texts}>
        <h4>
          <a href={concert.url} target="_blank" rel="noreferrer nofollow">
            {concert.title}
            <OpenInNew />
          </a>
        </h4>
        <p className={s.facts}>{getFacts(concert, country).join(" · ")}</p>
        {notice && (
          <p className={clsx(s.notice, { [s.bad!]: notice.bad })}>
            {notice.text}
          </p>
        )}
        <LineUp concert={concert} />
        {concert.tickets && concert.status === "scheduled" && (
          <p>
            <a
              href={concert.tickets.url}
              target="_blank"
              rel="noreferrer nofollow">
              {getTicketText(concert.tickets.seller)}
            </a>
          </p>
        )}
        {concert.reasons.slice(0, MAX_REASONS).map((entry) => (
          <p key={entry.artist} className={s.reason}>
            {concert.artists.length > 1 && (
              <>
                <ArtistName name={entry.artist} artistId={entry.artistId} />
                {": "}
              </>
            )}
            {entry.text}
          </p>
        ))}
      </div>
      <div className={s.actions}>
        {concert.mark === "hidden" ? (
          <Button size="sm" onClick={() => onMark(null)}>
            Show again
          </Button>
        ) : (
          <>
            <Chip
              icon={concert.mark === "interested" ? <Star /> : <StarBorder />}
              selected={concert.mark === "interested"}
              onClick={() => toggle("interested")}>
              Interested
            </Chip>
            <Chip
              icon={<Check />}
              selected={concert.mark === "going"}
              onClick={() => toggle("going")}>
              Going
            </Chip>
            {concert.mark && (
              <LinkButton
                variant="ghost"
                size="sm"
                icon={<CalendarMonthOutlined />}
                to={getConcertCalendarUrl(concert.id)}
                reloadDocument
                download
                title="Add to calendar"
                aria-label={`Add ${concert.title} on ${formatDay(concert.day)} to your calendar`}
              />
            )}
            <Button
              variant="ghost"
              size="sm"
              icon={<VisibilityOffOutlined />}
              title="Hide"
              aria-label={`Hide ${concert.title}`}
              onClick={() => onMark("hidden")}
            />
          </>
        )}
      </div>
    </li>
  );
}
