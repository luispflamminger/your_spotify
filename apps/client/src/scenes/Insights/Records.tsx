import { useState } from "react";

import {
  Entities,
  PersonalRecord,
  RecordsReport,
} from "../../services/apis/insights";
import {
  Artwork,
  Button,
  formatCount,
  formatListening,
  formatPlural,
  LinkButton,
  Section,
} from "../../ui";
import { formatClock, formatDays, formatShortDay } from "./dates";
import { DayDialog } from "./DayDialog";
import { Finding, ReportView } from "./View";

import s from "./Records.module.css";

export default function Records() {
  return (
    <ReportView name="records">
      {({ report, artists, songs }) => (
        <RecordWall report={report} artists={artists} songs={songs} />
      )}
    </ReportView>
  );
}

interface RecordText {
  title: string;
  value: string;
  detail?: string;
}

/** The words for a record. `name` is the song or the artist of it. */
export function describe(record: PersonalRecord, name: string): RecordText {
  // One play does not put an artist in front of the others.
  const leads = (record.artistPlays ?? 0) > 1;
  switch (record.kind) {
    case "longest-session":
      return {
        title: "Longest session",
        value: formatListening(record.ms!),
        detail:
          record.plays === 1
            ? `One play: ${name}.`
            : `${formatPlural(record.plays!, "play")} without a longer break.${leads ? ` ${name} played most.` : ""}`,
      };
    case "biggest-day":
      return {
        title: "Biggest day",
        value: formatListening(record.ms!),
        detail: `${formatPlural(record.plays!, "play")}${leads ? `, with ${name} in front` : ""}.`,
      };
    case "latest-night":
      return {
        title: "Latest night",
        value: formatClock(record.minute!),
        detail: `It began at ${formatClock(record.startMinute!)} and ended with ${name}.`,
      };
    case "earliest-morning":
      return {
        title: "Earliest morning",
        value: formatClock(record.minute!),
        detail: `First song after the night: ${name}.`,
      };
    case "song-in-a-day":
      return {
        title: "Same song in one day",
        value: `${formatCount(record.plays!)}×`,
        detail: name,
      };
    case "song-in-a-row":
      return {
        title: "Same song in a row",
        value: `${formatCount(record.plays!)}×`,
        detail: name,
      };
    case "artist-in-a-day":
      return {
        title: "Same artist in one day",
        value: `${formatCount(record.plays!)}×`,
        detail: `${name}, for ${formatListening(record.ms!)}.`,
      };
    case "most-artists":
      return {
        title: "Most artists in one day",
        value: formatCount(record.artists!),
        detail: `${name} was one of them.`,
      };
    case "most-new-artists":
      return {
        title: "Most discoveries in one day",
        value: formatPlural(record.artists!, "artist"),
        detail: leads
          ? `${name} is the one you have played most since.`
          : `${name} was one of them.`,
      };
    case "longest-streak":
      return {
        title: "Longest streak",
        value: formatPlural(record.days!, "day"),
        detail: "Not one day without music.",
      };
    case "longest-silence":
      return {
        title: "Longest silence",
        value: formatPlural(record.days!, "day"),
        detail: "Nothing was recorded.",
      };
    case "most-loyal":
      return {
        title: "Most faithful song",
        value: formatPlural(record.months!, "month"),
        detail: `${name} played in so many different months.`,
      };
  }
}

function RecordWall({
  report,
  artists,
  songs,
}: { report: RecordsReport } & Entities) {
  const [day, setDay] = useState<string>();
  const { records, milestones, next, total } = report;
  const longest = records.find(({ kind }) => kind === "longest-session")!;
  return (
    <>
      <div>
        <Finding>
          Your longest session took <em>{formatListening(longest.ms!)}</em>, on{" "}
          {formatShortDay(longest.day)}.
          {next &&
            ` Play number ${formatCount(next.play)} is ${formatPlural(next.left, "play")} away${next.day ? ` and could come around ${formatShortDay(next.day)}` : ""}.`}
        </Finding>
        <ul className={s.wall}>
          {records.map((record) => {
            const song = record.songId ? songs[record.songId] : undefined;
            const artist = record.artistId
              ? artists[record.artistId]
              : undefined;
            const picture = song ?? artist;
            const text = describe(record, picture?.name ?? "Unknown");
            const link = song
              ? `/song/${song.id}`
              : artist && `/artist/${artist.id}`;
            return (
              <li key={record.kind} data-wide={record === records[0]}>
                {picture && (
                  <Artwork
                    images={picture.images}
                    name={picture.name}
                    size={64}
                    round={!song}
                  />
                )}
                <h3>{text.title}</h3>
                <strong>{text.value}</strong>
                <p>{text.detail}</p>
                <footer>
                  {record.until ? (
                    <span>{formatDays(record.day, record.until)}</span>
                  ) : (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setDay(record.day)}>
                      {formatShortDay(record.day)}
                    </Button>
                  )}
                  {link && (
                    <LinkButton size="sm" variant="ghost" to={link}>
                      {song ? "Song" : "Artist"}
                    </LinkButton>
                  )}
                </footer>
              </li>
            );
          })}
        </ul>
      </div>

      <Section
        title="Milestones"
        description={`The songs that rounded the number, on the way to ${formatPlural(total, "play")}.`}>
        <ol className={s.milestones}>
          {milestones.map(({ play, day: date, songId }) => {
            const song = songs[songId];
            return (
              <li key={play}>
                <button type="button" onClick={() => setDay(date)}>
                  <Artwork
                    images={song?.images}
                    name={song?.name ?? "?"}
                    size="fill"
                  />
                  <strong>
                    {play === 1 ? "The first play" : formatCount(play)}
                  </strong>
                  <span>{song?.name ?? "Unknown song"}</span>
                  <span>{song?.artistName}</span>
                  <time>{formatShortDay(date)}</time>
                </button>
              </li>
            );
          })}
        </ol>
      </Section>
      <DayDialog date={day} onClose={() => setDay(undefined)} />
    </>
  );
}
