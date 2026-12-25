import { recapApi, RecapPeriod } from "../../services/apis/recap";
import { LinkButton, useQuery } from "../../ui";
import { CoverArt, useCoverColors } from "./art/CoverArt";

import s from "./RecapBanner.module.css";

function Banner({ year, next }: { year: RecapPeriod; next?: RecapPeriod }) {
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
        <p>
          The year that sounded like {year.topArtist.name}. Your recap is ready.
        </p>
        <div className={s.actions}>
          <LinkButton to={`/recap/${year.period}`} className={s.watch}>
            Watch the recap
          </LinkButton>
          {next && (
            <LinkButton
              to={`/recap/${next.period}`}
              variant="ghost"
              className={s.next}>
              {next.period} so far
            </LinkButton>
          )}
        </div>
      </div>
    </section>
  );
}

const DECEMBER = 11;

/** On Home around New Year: the way into the recap of the last full year. */
export function RecapBanner() {
  const today = new Date();
  const inSeason = today.getMonth() === DECEMBER || today.getMonth() === 0;
  const { data } = useQuery(inSeason ? "recaps" : null, recapApi.periods);
  const finished = data?.years.find((year) => !year.running);
  // A user who paused for years does not need a reminder of an old one.
  if (finished?.period !== String(today.getFullYear() - 1)) {
    return null;
  }
  return (
    <Banner
      year={finished}
      next={
        today.getMonth() === DECEMBER
          ? data?.years.find((year) => year.running)
          : undefined
      }
    />
  );
}
