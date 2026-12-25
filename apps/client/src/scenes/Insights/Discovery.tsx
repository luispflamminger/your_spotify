import { ReactNode } from "react";
import { Link } from "react-router-dom";

import {
  DEVICES,
  DiscoveryReport,
  Entities,
} from "../../services/apis/insights";
import {
  Artwork,
  Bars,
  formatCount,
  formatDecimal,
  formatListening,
  formatPlural,
  formatShare,
  Section,
} from "../../ui";
import { seriesColor } from "./chartTools";
import { addMonths, DAY_MS, formatMonth, formatShortDay } from "./dates";
import { MakePlaylist } from "./MakePlaylist";
import { StackedColumns, YearLines } from "./simpleCharts";
import { SongRows } from "./SongRows";
import { Finding, ReportView } from "./View";

import s from "./Discovery.module.css";

const LIST_LENGTH = 6;
/** Below this, too few release years are known for a statement. */
const MIN_RELEASE_COVERAGE = 0.3;
/** With fewer new artists, a chart or a percentage says nothing. */
const MIN_FOUND = 10;
/** One bar is no chart. */
const MIN_RELEASE_YEARS = 10;

export default function Discovery() {
  return (
    <ReportView name="discovery">
      {({ report, artists, songs }) => (
        <DiscoveryStory report={report} artists={artists} songs={songs} />
      )}
    </ReportView>
  );
}

function DiscoveryStory({
  report,
  artists,
  songs,
}: { report: DiscoveryReport } & Entities) {
  const { concentration, release, control, devices, skips } = report;
  const quarters = toQuarters(report.newArtists);
  const settled = quarters.filter(({ open }) => !open);
  const found = settled.reduce((sum, quarter) => sum + quarter.found, 0);
  const stayed = settled.reduce((sum, quarter) => sum + quarter.stayed, 0);
  const focus = concentration.byYear;
  const narrowest = findNarrowest(focus);

  return (
    <>
      <div>
        <Finding>
          You have played {formatPlural(concentration.artists, "artist")}
          {concentration.artists > 1 && (
            <>
              , and{" "}
              <em>
                {concentration.artistsForHalf === 1
                  ? "one of them fills"
                  : `${formatCount(concentration.artistsForHalf)} of them fill`}{" "}
                half of the time
              </em>
            </>
          )}
          .
          {found >= MIN_FOUND &&
            ` Of the new ones, ${formatShare(stayed / found)} are still around after three months.`}
        </Finding>
        {quarters.length > 1 &&
          quarters.reduce((sum, quarter) => sum + quarter.found, 0) >=
            MIN_FOUND && (
            <Section
              title="New artists"
              description="Artists you heard for the first time, and whether you still played them 90 days later.">
              <StackedColumns
                label="New artists per quarter"
                height={220}
                format={formatCount}
                series={[
                  { key: "stayed", label: "Stayed", color: "var(--accent)" },
                  {
                    key: "gone",
                    label: "Did not stay",
                    color: "var(--line-strong)",
                  },
                  {
                    key: "open",
                    label: "Too early to say",
                    color: "var(--heat-1)",
                  },
                ].filter(
                  ({ key }) => key !== "open" || quarters.some((q) => q.open),
                )}
                data={quarters.map((quarter) => ({
                  key: quarter.from,
                  title: `${formatMonth(quarter.from)} – ${formatMonth(quarter.to)}`,
                  tick: quarter.from.endsWith("-01")
                    ? `’${quarter.from.slice(2, 4)}`
                    : undefined,
                  values: quarter.open
                    ? { open: quarter.found }
                    : {
                        stayed: quarter.stayed,
                        gone: quarter.found - quarter.stayed,
                      },
                }))}
              />
            </Section>
          )}
      </div>

      <div className={s.pair}>
        {focus.length > 1 && (
          <Section
            title="Few or many"
            description={`How many artists make half of your listening time.${narrowest ? ` ${narrowest.year} was your most loyal year, with ${formatCount(narrowest.artistsForHalf)}.` : ""}`}>
            <Bars
              label="Artists that make half of the listening time per year"
              height={170}
              data={focus.map(({ year, artists: all, artistsForHalf }) => ({
                key: String(year),
                label: `’${String(year).slice(2)}`,
                value: artistsForHalf,
                highlighted: year === narrowest?.year,
                title: `${year}: ${formatCount(artistsForHalf)} of ${formatPlural(all, "artist")}`,
              }))}
            />
          </Section>
        )}
        {release.coverage >= MIN_RELEASE_COVERAGE && (
          <MusicAge release={release} />
        )}
      </div>

      {report.comebacks.length > 0 && (
        <Section
          title="Comebacks"
          description="Artists you loved, left for more than a year, and found again.">
          <Comebacks comebacks={report.comebacks} artists={artists} />
        </Section>
      )}

      {report.forgotten.length > 0 && (
        <Section
          title="Forgotten favourites"
          description="Once on repeat, and not played for more than a year."
          actions={
            <MakePlaylist
              songIds={report.forgotten.map(({ songId }) => songId)}
              primary
            />
          }>
          <div className={s.columns}>
            <SongRows
              songs={songs}
              items={report.forgotten
                .slice(0, 10)
                .map(({ songId, plays, lastDay }) => ({
                  songId,
                  detail: `last in ${formatMonth(lastDay.slice(0, 7))}`,
                  value: `${formatCount(plays)}×`,
                }))}
            />
          </div>
        </Section>
      )}

      <div className={s.lists}>
        <SongList
          title="Days of obsession"
          description="One song, again and again on one day."
          entries={report.obsessions.map(({ songId, day, plays }) => ({
            songId,
            detail: formatShortDay(day),
            value: `${plays}×`,
          }))}
          songs={songs}
        />
        <SongList
          title="One-hit loves"
          description="You love one song of the artist, and nothing else."
          entries={report.oneHits.map(({ songId, plays }) => ({
            songId,
            value: `${formatCount(plays)}×`,
          }))}
          songs={songs}
        />
        {skips && (
          <>
            <SongList
              title="Never skipped"
              description="Not once in the first 30 seconds."
              entries={skips.never.map(({ songId, starts }) => ({
                songId,
                value: `${formatCount(starts)}×`,
              }))}
              songs={songs}
            />
            <SongList
              title="Always skipped"
              description="They start, and you press the button."
              entries={skips.always.map(({ songId, skips: count, starts }) => ({
                songId,
                value: `${count} of ${starts}`,
              }))}
              songs={songs}
            />
          </>
        )}
      </div>

      <div className={s.pair}>
        {control.length > 1 && (
          <Section
            title="Who chooses?"
            description="Share of the plays with shuffle on, and of those that you started yourself. All others just came next.">
            <YearLines
              label="Shuffle and chosen songs per year"
              years={control.map(({ year }) => year)}
              max={1}
              format={formatShare}
              series={[
                {
                  key: "shuffle",
                  label: "shuffle",
                  color: seriesColor(1),
                  values: control.map((entry) => entry.shuffle),
                },
                {
                  key: "chosen",
                  label: "by hand",
                  color: seriesColor(2),
                  values: control.map((entry) => entry.chosen),
                },
              ]}
            />
          </Section>
        )}
        {devices.length > 1 && (
          <Section
            title="Where it plays"
            description="Share of the listening time per device.">
            <Devices devices={devices} />
          </Section>
        )}
      </div>
    </>
  );
}

/** The year with the fewest artists, if it stands out. */
export function findNarrowest(
  years: DiscoveryReport["concentration"]["byYear"],
) {
  const [first, second] = years.toSorted(
    (a, b) => a.artistsForHalf - b.artistsForHalf,
  );
  return first && second && first.artistsForHalf < second.artistsForHalf
    ? first
    : undefined;
}

/** Months are too thin for a phone, and jump from one to the next. */
function toQuarters(months: DiscoveryReport["newArtists"]) {
  const quarters: {
    from: string;
    to: string;
    found: number;
    stayed: number;
    /** It is too early to say who stayed. */
    open: boolean;
  }[] = [];
  for (const { month, found, stayed } of months) {
    const number = Number(month.slice(5));
    const from = addMonths(month, -((number - 1) % 3));
    let quarter = quarters.at(-1);
    if (quarter?.from !== from) {
      quarter = { from, to: month, found: 0, stayed: 0, open: false };
      quarters.push(quarter);
    }
    quarter.to = month;
    quarter.found += found;
    quarter.stayed += stayed ?? 0;
    quarter.open ||= stayed === null;
  }
  return quarters;
}

function MusicAge({ release }: { release: DiscoveryReport["release"] }) {
  const total = release.byReleaseYear.reduce((sum, { ms }) => sum + ms, 0);
  const known = release.byYear.filter(({ medianAge }) => medianAge !== null);
  const last = known.at(-1);
  const first = release.byReleaseYear[0]!.year;
  const end = release.byReleaseYear.at(-1)!.year;
  // Single songs from long ago would press the others to the edge.
  const start = Math.min(
    end - MIN_RELEASE_YEARS + 1,
    Math.max(first, Math.min(1970, end - 30)),
  );
  const byYear = new Map(
    release.byReleaseYear.map(({ year, ms }) => [year, ms]),
  );
  const older = release.byReleaseYear
    .filter(({ year }) => year < start)
    .reduce((sum, { ms }) => sum + ms, 0);
  const bars = Array.from({ length: end - start + 1 }, (_, index) => ({
    year: start + index,
    ms: byYear.get(start + index) ?? 0,
  }));
  const top = Math.max(...bars.map(({ ms }) => ms));
  return (
    <Section
      title="How old your music is"
      description={
        <>
          {last &&
            (last.medianAge === 0
              ? `Half of what you played in ${last.year} came out in the same year. `
              : `Half of what you played in ${last.year} was at most ${formatPlural(last.medianAge!, "year")} old. `)}
          Listening time by release year.
        </>
      }>
      <Bars
        label="Listening time by release year"
        height={170}
        data={bars.map(({ year, ms }) => ({
          key: String(year),
          label: year % 10 === 0 ? String(year) : "",
          value: ms,
          highlighted: ms === top,
          title: `Released in ${year}: ${formatListening(ms)}, ${formatShare(ms / total)}`,
        }))}
      />
      <p className={s.note}>
        The release year is known for {formatShare(release.coverage)} of your
        listening time.
        {older > 0 &&
          ` ${formatShare(older / total)} of it is older than ${start}.`}
      </p>
    </Section>
  );
}

function Comebacks({
  comebacks,
  artists,
}: {
  comebacks: DiscoveryReport["comebacks"];
  artists: Entities["artists"];
}) {
  const from = Math.min(...comebacks.map(({ left }) => Date.parse(left)));
  const to = Math.max(...comebacks.map(({ returned }) => Date.parse(returned)));
  const span = Math.max(DAY_MS, to - from);
  // Some room on both sides for the time before and after.
  const position = (day: string) => 8 + ((Date.parse(day) - from) / span) * 80;
  return (
    <ul className={s.comebacks}>
      {comebacks.slice(0, LIST_LENGTH).map((comeback) => {
        const artist = artists[comeback.artistId];
        if (!artist) {
          return null;
        }
        const [left, right] = [
          position(comeback.left),
          position(comeback.returned),
        ];
        return (
          <li key={artist.id}>
            <Artwork
              images={artist.images}
              name={artist.name}
              round
              size={48}
            />
            <div>
              <Link to={`/artist/${artist.id}`}>{artist.name}</Link>
              <span>
                {formatDecimal(comeback.gapDays / 365)} years of silence
              </span>
            </div>
            <div className={s.gap} aria-hidden>
              <span
                className={s.playing}
                style={{ left: 0, right: `${100 - left}%` }}
              />
              <span
                className={s.playing}
                style={{ left: `${right}%`, right: 0 }}
              />
              <time style={{ right: `${100 - left}%` }}>
                {formatMonth(comeback.left.slice(0, 7))}
              </time>
              <time style={{ left: `${right}%` }}>
                {formatMonth(comeback.returned.slice(0, 7))}
              </time>
            </div>
            <span className={s.hidden}>
              From {formatShortDay(comeback.left)} to{" "}
              {formatShortDay(comeback.returned)}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function SongList({
  title,
  description,
  entries,
  songs,
}: {
  title: string;
  description: string;
  entries: { songId: string; detail?: string; value: ReactNode }[];
  songs: Entities["songs"];
}) {
  return entries.length === 0 ? null : (
    <Section title={title} description={description}>
      <SongRows songs={songs} items={entries.slice(0, LIST_LENGTH)} />
    </Section>
  );
}

function Devices({ devices }: { devices: DiscoveryReport["devices"] }) {
  const kinds = Object.entries(DEVICES)
    .map(([key, label], index) => ({
      key,
      label,
      color: seriesColor(index + 1),
    }))
    .filter(({ key }) =>
      devices.some(
        ({ shares }) => (shares[key as keyof typeof shares] ?? 0) > 0,
      ),
    );
  return (
    <StackedColumns
      label="Share of the listening time per device and year"
      max={1}
      height={190}
      format={formatShare}
      series={kinds}
      data={devices.map(({ year, shares }) => ({
        key: String(year),
        title: String(year),
        tick: `’${String(year).slice(2)}`,
        values: shares,
      }))}
    />
  );
}
