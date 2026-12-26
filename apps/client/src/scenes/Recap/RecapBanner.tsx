import { recapApi, RecapPeriod } from "../../services/apis/recap";
import { LinkButton, useQuery } from "../../ui";
import { CoverArt, useCoverColors } from "./art/CoverArt";

import s from "./RecapBanner.module.css";

function Banner({ year, daysLeft }: { year: RecapPeriod; daysLeft: number }) {
  const colors = useCoverColors(year.cover, year.period);
  return (
    <section
      className={s.root}
      style={{ background: colors.ground, color: colors.ink }}
      aria-label={`Recap ${year.period}`}>
      <CoverArt
        cover={year.cover}
        colors={colors}
        columns={6}
        fit="cover"
        className={s.art}
      />
      <div className={s.words}>
        <h2>{year.period}</h2>
        <p>{describeYear(year, daysLeft)}</p>
        <div className={s.actions}>
          <LinkButton to={`/recap/${year.period}`} className={s.watch}>
            {year.running ? "Watch the year so far" : "Watch the recap"}
          </LinkButton>
        </div>
      </div>
    </section>
  );
}

/** With fewer plays, the top artist is only chance. */
const MIN_TOP_PLAYS = 3;

function describeYear(year: RecapPeriod, daysLeft: number) {
  const { running, topArtist, topArtistPlays } = year;
  const end = running ? describeDaysLeft(daysLeft) : "Your recap is ready.";
  if (topArtistPlays < MIN_TOP_PLAYS) {
    return end;
  }
  return running
    ? `The year that sounds like ${topArtist.name}, so far. ${end}`
    : `The year that sounded like ${topArtist.name}. ${end}`;
}

const describeDaysLeft = (days: number) =>
  days === 0
    ? "Today is its last day."
    : days === 1
      ? "One day is left."
      : `${days} days are left.`;

const JANUARY = 0;
const DECEMBER = 11;
const LAST_DAY = 31;

/**
 * On Home around New Year: the way into the recap of the running year in
 * December, and into the one of the finished year in January.
 */
export function RecapBanner() {
  const today = new Date();
  const month = today.getMonth();
  const inSeason = month === DECEMBER || month === JANUARY;
  const { data } = useQuery(inSeason ? "recaps" : null, recapApi.periods);
  const running = month === DECEMBER;
  const wanted = String(today.getFullYear() - (running ? 0 : 1));
  const year = data?.years.find(
    (entry) => entry.period === wanted && entry.running === running,
  );
  return year ? (
    <Banner year={year} daysLeft={LAST_DAY - today.getDate()} />
  ) : null;
}
