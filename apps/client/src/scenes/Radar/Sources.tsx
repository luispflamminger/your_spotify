import { ConcertSource } from "../../services/apis/radar";
import { formatPlural, formatRelative, Section } from "../../ui";

import s from "./concerts.module.css";

function describeState({ checkedAt, failingSince, events }: ConcertSource) {
  if (failingSince) {
    return `Not working since ${formatRelative(failingSince).replace(/ ago$/, "")}${checkedAt ? `. Last read ${formatRelative(checkedAt)}` : ""}`;
  }
  return checkedAt
    ? `${formatPlural(events, "event")}, read ${formatRelative(checkedAt)}`
    : "Not read yet";
}

interface SourcesProps {
  sources: ConcertSource[];
  city: string;
}

/** Says honestly what Radar can find and what it cannot find. */
export function Sources({ sources, city }: SourcesProps) {
  const isLocal = sources.some(({ local }) => local);
  return (
    <Section
      title="Where the concerts come from"
      description={
        isLocal
          ? "Radar reads these sources once a day. They list only some of the concerts, so an artist who is missing here can still play near you."
          : `No source here knows all concerts in ${city}. Expect to find only a few of them.`
      }>
      <ul className={s.sources}>
        {sources.map((source) => (
          <li key={source.id}>
            <a href={source.homepage} target="_blank" rel="noreferrer">
              {source.name}
            </a>
            <span>{source.covers}</span>
            <span className={source.failingSince && s.bad}>
              {describeState(source)}
            </span>
          </li>
        ))}
      </ul>
    </Section>
  );
}
