import { Add, Remove } from "@mui/icons-material";
import { useState } from "react";
import { Link } from "react-router-dom";

import { Entities, Era, LifeReport } from "../../services/apis/insights";
import { directionOf } from "../../services/bidi";
import {
  Artwork,
  Button,
  EntityList,
  EntityRow,
  formatListening,
  formatPlural,
  formatShare,
  Section,
  Segmented,
} from "../../ui";
import { OTHER_COLOR } from "./chartTools";
import { addMonths, formatMonth, formatShortDay } from "./dates";
import { FAMILY_LABELS, familyColor, hasOwnColor } from "./families";
import { MakePlaylist } from "./MakePlaylist";
import { River, visibleStreams } from "./River";
import { SongRows } from "./SongRows";
import { assignColors, Stream } from "./streams";
import { TimeWindow, zoomBy } from "./useTimeZoom";
import { Finding, ReportView } from "./View";

import s from "./Life.module.css";

const MAX_ARTISTS = 26;
const MAX_ARTISTS_ZOOMED = 14;
/** Below this many months, fewer artists with larger streams say more. */
const ZOOMED_MONTHS = 48;
const LEGEND_LENGTH = 14;
const SONGS_SHOWN = 8;
/** If no artist has more of the music, it belongs to nobody. */
const MIN_ERA_SHARE = 0.03;

export default function Life() {
  return (
    <ReportView name="life">
      {({ report, artists, songs }) => (
        <LifeStory report={report} artists={artists} songs={songs} />
      )}
    </ReportView>
  );
}

const hasLead = (era: Era) =>
  era.artists.some(({ share }) => share >= MIN_ERA_SHARE);

const eraName = (era: Era, artists: Entities["artists"]) =>
  hasLead(era)
    ? era.artists
        .flatMap(({ id }) => artists[id]?.name ?? [])
        .slice(0, 2)
        .join(" and ")
    : "Many different artists";

function LifeStory({
  report,
  artists,
  songs,
}: { report: LifeReport } & Entities) {
  const monthCount = report.totals.length;
  const [mode, setMode] = useState<"artists" | "genres">("artists");
  const [window, setWindow] = useState<TimeWindow>([0, monthCount]);
  const [eraIndex, setEraIndex] = useState<number>();
  const [focused, setFocused] = useState<string>();

  const monthAt = (index: number) =>
    formatMonth(addMonths(report.firstMonth, index));
  const datesOf = (era: Era) =>
    era.from === era.to
      ? monthAt(era.from)
      : `${monthAt(era.from)} – ${monthAt(era.to)}`;

  const streams =
    mode === "artists" ? artistStreams(report, artists) : familyStreams(report);
  const maxStreams =
    window[1] - window[0] > ZOOMED_MONTHS ? MAX_ARTISTS : MAX_ARTISTS_ZOOMED;
  const legend = visibleStreams(
    streams,
    window,
    mode === "artists" ? LEGEND_LENGTH : maxStreams,
  );

  const { eras } = report;
  // Without favourites, the streams would be thin lines with long gaps.
  const hasRiver = mode === "genres" || eras.some(hasLead);
  // Near the start of the data, nobody knows when an artist was new.
  const firstPlays = report.firstPlays.filter(({ fromStart }) => !fromStart);
  const longest = eras.reduce((best, era) =>
    era.to - era.from > best.to - best.from ? era : best,
  );
  const era = eraIndex === undefined ? undefined : eras[eraIndex]!;

  function selectEra(index: number | undefined) {
    setEraIndex(index);
    if (index === undefined) {
      setWindow([0, monthCount]);
      return;
    }
    const { from, to } = eras[index]!;
    // Some months around the era show what it grew out of.
    const margin = Math.max(3, Math.round((to - from) / 3));
    setWindow([
      Math.max(0, from - margin),
      Math.min(monthCount, to + 1 + margin),
    ]);
  }

  return (
    <>
      <div>
        <Finding>
          {eras.length > 1 ? (
            <>
              Your music has had {eras.length} eras since {monthAt(0)}. The
              longest one, {datesOf(longest)},{" "}
              {hasLead(longest) ? (
                <>
                  had much more of <em>{eraName(longest, artists)}</em> than the
                  other times.
                </>
              ) : (
                <>
                  belonged to <em>no single artist</em>.
                </>
              )}
            </>
          ) : hasLead(longest) ? (
            <>
              One era so far. Most of the music since {monthAt(0)} came from{" "}
              <em>{eraName(longest, artists)}</em>.
            </>
          ) : (
            <>
              One era so far: since {monthAt(0)}, <em>no artist</em> has come
              back often enough to set the tone.
            </>
          )}
        </Finding>
        <div className={s.controls}>
          {report.families.length > 0 && (
            <Segmented
              size="sm"
              label="Show"
              value={mode}
              onChange={(value) => {
                setMode(value);
                setFocused(undefined);
              }}
              options={[
                { value: "artists", label: "Artists" },
                { value: "genres", label: "Genres" },
              ]}
            />
          )}
          {hasRiver && (
            <span className={s.zoom}>
              <Button
                size="sm"
                variant="ghost"
                icon={<Remove />}
                aria-label="Show more time"
                disabled={window[1] - window[0] >= monthCount}
                onClick={() => setWindow(zoomBy(window, 0.5, monthCount))}
              />
              <Button
                size="sm"
                variant="ghost"
                icon={<Add />}
                aria-label="Show less time"
                onClick={() => setWindow(zoomBy(window, 2, monthCount))}
              />
              {window[1] - window[0] < monthCount && (
                <Button size="sm" onClick={() => selectEra(undefined)}>
                  All years
                </Button>
              )}
            </span>
          )}
        </div>
        {hasRiver && (
          <>
            <River
              label="Listening time of the most played artists"
              streams={streams}
              maxStreams={maxStreams}
              firstMonth={report.firstMonth}
              monthCount={monthCount}
              window={window}
              onWindow={setWindow}
              selected={era}
              focused={focused}
              above={(x, width) => (
                <FirstPlayMarks
                  report={report}
                  artists={artists}
                  x={x}
                  width={width}
                  onFocus={mode === "artists" ? setFocused : undefined}
                />
              )}
              below={(x, width) => (
                <div className={s.eras} role="group" aria-label="Eras">
                  {eras.map((entry, index) => {
                    const left = Math.max(0, x(entry.from));
                    const right = Math.min(width, x(entry.to + 1));
                    return (
                      right > left && (
                        <button
                          key={entry.from}
                          type="button"
                          aria-pressed={index === eraIndex}
                          data-shown={entry === (era ?? longest)}
                          aria-label={`${eraName(entry, artists)}, ${datesOf(entry)}`}
                          title={`${eraName(entry, artists)}, ${datesOf(entry)}`}
                          style={{ left, width: right - left - 2 }}
                          onClick={() =>
                            selectEra(index === eraIndex ? undefined : index)
                          }>
                          <span dir={directionOf(eraName(entry, artists))}>
                            {right - left > 76
                              ? eraName(entry, artists)
                              : right - left > 14 && index + 1}
                          </span>
                        </button>
                      )
                    );
                  })}
                </div>
              )}
            />
            <ul className={s.legend} aria-label="Colours">
              {legend.map((stream) => (
                <li
                  key={stream.id}
                  onPointerEnter={(event) =>
                    event.pointerType === "mouse" && setFocused(stream.id)
                  }
                  onPointerLeave={() => setFocused(undefined)}>
                  <i style={{ background: stream.color }} />
                  {mode === "artists" ? (
                    <Link to={`/artist/${stream.id}`}>{stream.name}</Link>
                  ) : (
                    stream.name
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      <EraDetail
        key={eraIndex ?? "all"}
        era={era ?? longest}
        dates={datesOf(era ?? longest)}
        artists={artists}
        songs={songs}
        onStep={(step) =>
          selectEra(
            Math.min(
              eras.length - 1,
              Math.max(0, (eraIndex ?? eras.indexOf(longest)) + step),
            ),
          )
        }
        position={eraIndex ?? eras.indexOf(longest)}
        count={eras.length}
      />

      {firstPlays.length > 0 && (
        <Section
          title="Where today’s favourites began"
          description="The first time you played the artists you play most now.">
          <ol className={s.firsts}>
            {firstPlays.map((first) => {
              const artist = artists[first.artistId];
              return (
                artist && (
                  <li key={first.artistId}>
                    <Artwork
                      images={artist.images}
                      name={artist.name}
                      round
                      size={48}
                    />
                    <span className={s.firsttexts}>
                      <time>{formatShortDay(first.day)}</time>
                      <Link to={`/artist/${artist.id}`}>{artist.name}</Link>
                      <span>with {songs[first.songId]?.name ?? "a song"}</span>
                    </span>
                  </li>
                )
              );
            })}
          </ol>
        </Section>
      )}
    </>
  );
}

function artistStreams(
  report: LifeReport,
  artists: Entities["artists"],
): Stream[] {
  const streams = report.artists.map(({ id, months }) => {
    const values = Array<number>(report.totals.length).fill(0);
    for (const [month, minutes] of months) {
      values[month] = minutes;
    }
    return { id, months: values };
  });
  const colors = assignColors(streams);
  return streams.flatMap(({ id, months }) => {
    const name = artists[id]?.name;
    const color = colors.get(id);
    return name && color ? [{ id, name, months, color }] : [];
  });
}

function familyStreams({ families }: LifeReport): Stream[] {
  const named = families.filter(({ family }) => hasOwnColor(family));
  const others = families.filter(({ family }) => !hasOwnColor(family));
  return [
    ...named.map(({ family, label, months }) => ({
      id: family,
      name: label,
      months,
      color: familyColor(family),
    })),
    ...(others.length > 0
      ? [
          {
            id: "other",
            name: "Other",
            color: OTHER_COLOR,
            months: others[0]!.months.map((_, month) =>
              others.reduce((sum, other) => sum + other.months[month]!, 0),
            ),
          },
        ]
      : []),
  ];
}

const MARK_SIZE = 28;
const MAX_MARK_ROWS = 3;

/** Portraits at the first play of today's favourites. */
function FirstPlayMarks({
  report,
  artists,
  x,
  width,
  onFocus,
}: {
  report: LifeReport;
  artists: Entities["artists"];
  x: (month: number) => number;
  width: number;
  onFocus?: (artistId: string | undefined) => void;
}) {
  const rows: number[] = [];
  const marks = report.firstPlays.flatMap((first) => {
    const artist = artists[first.artistId];
    const left = x(first.month + 0.5);
    if (!artist || first.fromStart || left < 0 || left > width) {
      return [];
    }
    const free = rows.findIndex((end) => end <= left - MARK_SIZE);
    const row = free === -1 ? rows.length : free;
    if (row >= MAX_MARK_ROWS) {
      return [];
    }
    rows[row] = left;
    return [{ ...first, artist, left, row }];
  });
  if (marks.length === 0) {
    return null;
  }
  const height = rows.length * (MARK_SIZE + 3);
  return (
    <div
      className={s.marks}
      style={{ height }}
      role="group"
      aria-label="First plays of today’s favourites">
      {marks.map(({ artist, left, row, day }) => (
        <Link
          key={artist.id}
          to={`/artist/${artist.id}`}
          title={`${artist.name}, first played on ${formatShortDay(day)}`}
          aria-label={`${artist.name}, first played on ${formatShortDay(day)}`}
          style={{
            left: Math.min(
              width - MARK_SIZE,
              Math.max(0, left - MARK_SIZE / 2),
            ),
            bottom: row * (MARK_SIZE + 3),
          }}
          onPointerEnter={(event) =>
            event.pointerType === "mouse" && onFocus?.(artist.id)
          }
          onPointerLeave={() => onFocus?.(undefined)}>
          <Artwork
            images={artist.images}
            name={artist.name}
            round
            size={MARK_SIZE}
          />
        </Link>
      ))}
    </div>
  );
}

function EraDetail({
  era,
  dates,
  artists,
  songs,
  onStep,
  position,
  count,
}: Entities & {
  era: Era;
  dates: string;
  onStep: (step: number) => void;
  position: number;
  count: number;
}) {
  // The first ones name the era: they were played much more than at other times.
  const known = era.artists
    .filter(({ id }) => artists[id])
    .sort((a, b) => b.ms - a.ms);
  return (
    <section className={s.era}>
      <header>
        <div>
          <span className={s.eradates}>
            {count > 1 && `Era ${position + 1} of ${count} · `}
            {dates}
          </span>
          <h2>{eraName(era, artists)}</h2>
          <p>
            {formatListening(era.ms)} of music in{" "}
            {formatPlural(era.plays, "play")}
            {count > 1 && era.family && (
              <>. More {FAMILY_LABELS[era.family]} than at other times</>
            )}
            .
          </p>
        </div>
        <div className={s.eraactions}>
          {count > 1 && (
            <>
              <Button disabled={position === 0} onClick={() => onStep(-1)}>
                Earlier
              </Button>
              <Button
                disabled={position === count - 1}
                onClick={() => onStep(1)}>
                Later
              </Button>
            </>
          )}
          <MakePlaylist songIds={era.songIds} primary />
        </div>
      </header>
      <div className={s.eralists}>
        {hasLead(era) && (
          <div>
            <h3>
              {count > 1
                ? "Played much more than at other times"
                : "Played most"}
            </h3>
            <EntityList ordered>
              {known.map(({ id, ms, share }) => (
                <EntityRow
                  key={id}
                  name={artists[id]!.name}
                  images={artists[id]!.images}
                  round
                  to={`/artist/${id}`}
                  detail={`${formatShare(share)} of the time`}
                  bar={share / Math.max(...known.map((entry) => entry.share))}
                  trailing={formatListening(ms)}
                />
              ))}
            </EntityList>
          </div>
        )}
        <div>
          <h3>{count > 1 ? "Songs of this era" : "Songs"}</h3>
          <SongRows
            ordered
            songs={songs}
            items={era.songIds
              .slice(0, SONGS_SHOWN)
              .map((songId) => ({ songId }))}
          />
        </div>
      </div>
    </section>
  );
}
