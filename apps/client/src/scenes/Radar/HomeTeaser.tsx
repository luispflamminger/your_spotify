import { Link } from "react-router-dom";

import { radarApi } from "../../services/apis/radar";
import { useIsGuest } from "../../services/hooks/hooks";
import { Artwork, LinkButton, Section, useQuery } from "../../ui";
import { getPlace } from "./concertText";
import { formatCountdown, formatDayOfYear } from "./dates";
import { artistNames, TYPE_NAMES } from "./ReleaseCover";

import s from "./teaser.module.css";

/**
 * The next concerts and the newest releases, for the home page. It shows
 * nothing when there is nothing new, and nothing to guests.
 */
export function HomeTeaser() {
  const isGuest = useIsGuest();
  const { data } = useQuery(isGuest ? null : "radar-teaser", radarApi.teaser);
  if (!data || (data.concerts.length === 0 && data.releases.length === 0)) {
    return null;
  }
  return (
    <Section
      title="On your radar"
      actions={
        <LinkButton to="/radar" variant="ghost" size="sm">
          Open Radar
        </LinkButton>
      }>
      <div className={s.root}>
        {data.concerts.length > 0 && (
          <ul className={s.concerts}>
            {data.concerts.map((concert) => (
              <li key={concert.id}>
                <Link to="/radar">
                  <strong>{formatDayOfYear(concert.day)}</strong>
                  <span>
                    <b>{concert.title}</b>
                    <small>
                      {[formatCountdown(concert.day), getPlace(concert)]
                        .filter(Boolean)
                        .join(" · ")}
                    </small>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        {data.releases.length > 0 && (
          <ul className={s.releases}>
            {data.releases.map((release) => (
              <li key={release.id}>
                <Link to="/radar/releases">
                  <Artwork
                    images={release.images}
                    name={release.title}
                    size="fill"
                  />
                  <b>{release.title}</b>
                  <small>
                    {artistNames(release)} · {TYPE_NAMES[release.type]}
                  </small>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Section>
  );
}
