import { useState } from "react";
import { Link } from "react-router-dom";

import { recapApi, RecapMonth, RecapPeriod } from "../../services/apis/recap";
import {
  Artwork,
  Chip,
  EmptyState,
  ErrorState,
  Page,
  Reveal,
  Section,
  Skeleton,
  useQuery,
} from "../../ui";
import { PeriodCover } from "./art/PeriodCover";
import { formatBucket, formatMinutes, periodTitle } from "./format";

import s from "./Recaps.module.css";

function CoverLink({ period, wide }: { period: RecapPeriod; wide?: boolean }) {
  return (
    <Link
      to={`/recap/${period.period}`}
      className={s.cover}
      aria-label={`${periodTitle(period.period)}, ${period.topArtist.name}, ${formatMinutes(period.ms)} minutes`}>
      <PeriodCover period={period} wide={wide} />
    </Link>
  );
}

function Months({ months }: { months: RecapMonth[] }) {
  const years = [...new Set(months.map(({ period }) => period.slice(0, 4)))]
    .sort()
    .reverse();
  const [chosen, setChosen] = useState(years[0]!);
  return (
    <Section title="Months" description="A shorter story for a single month.">
      <div className={s.chips} role="group" aria-label="Year">
        {years.map((year) => (
          <Chip
            key={year}
            selected={year === chosen}
            onClick={() => setChosen(year)}>
            {year}
          </Chip>
        ))}
      </div>
      <ul className={s.months}>
        {months
          .filter(({ period }) => period.startsWith(chosen))
          .sort((a, b) => a.period.localeCompare(b.period))
          .map((month) => (
            <li key={month.period}>
              <Link to={`/recap/${month.period}`} className={s.month}>
                <Artwork
                  images={month.topArtist.images}
                  name={month.topArtist.name}
                  size={56}
                />
                <span>
                  <strong>{formatBucket(month.period)}</strong>
                  <span>{month.topArtist.name}</span>
                  <span>
                    {formatMinutes(month.ms)} min{month.running && " so far"}
                  </span>
                </span>
              </Link>
            </li>
          ))}
      </ul>
    </Section>
  );
}

/** All recaps: a poster for each year, and the months below. */
export default function Recaps() {
  const { data, error, refetch } = useQuery("recaps", recapApi.periods);
  const [latest, ...older] = data?.years ?? [];
  const isEmpty = data && !latest && data.months.length === 0;
  return (
    <Page
      title="Recap"
      description="Your music as a story, for each year, each month and all the time together.">
      {error ? (
        <ErrorState what="your recaps" onRetry={refetch} />
      ) : !data ? (
        <div role="status" aria-label="Loading">
          <Skeleton height={420} />
          <div className={s.years} style={{ marginTop: 16 }}>
            {[0, 1, 2, 3].map((index) => (
              <Skeleton key={index} height={380} />
            ))}
          </div>
        </div>
      ) : isEmpty ? (
        <EmptyState title="Not enough music yet">
          Your first recap appears when you have played about 20 songs in a
          month. If you import your history, all your years appear at once.
        </EmptyState>
      ) : (
        <>
          <div className={s.posters}>
            {latest && (
              <Reveal>
                <CoverLink period={latest} wide />
              </Reveal>
            )}
            <div className={s.years}>
              {data.all && (
                <Reveal>
                  <CoverLink period={data.all} />
                </Reveal>
              )}
              {older.map((year, index) => (
                <Reveal key={year.period} delay={(index % 4) * 0.05}>
                  <CoverLink period={year} />
                </Reveal>
              ))}
            </div>
          </div>
          {data.months.length > 0 && <Months months={data.months} />}
        </>
      )}
    </Page>
  );
}
