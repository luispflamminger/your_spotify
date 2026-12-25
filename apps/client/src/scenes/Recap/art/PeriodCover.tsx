import clsx from "clsx";

import { RecapPeriod } from "../../../services/apis/recap";
import { formatMinutes, periodTitle } from "../format";
import { CoverArt, useCoverColors } from "./CoverArt";

import s from "./PeriodCover.module.css";

interface PeriodCoverProps {
  period: RecapPeriod;
  /** A wide cover for a large place. */
  wide?: boolean;
}

/** The poster of a year or of all years: art from the data and the title. */
export function PeriodCover({ period, wide }: PeriodCoverProps) {
  const { cover } = period;
  const colors = useCoverColors(cover, period.period);
  const count = cover.tiles.length;
  const columns = wide
    ? Math.min(6, Math.ceil(count / 2))
    : count > 9
      ? 4
      : Math.min(3, count);
  return (
    <span
      className={clsx(s.root, { [s.wide!]: wide })}
      style={{ background: colors.ground, color: colors.ink }}>
      <CoverArt
        cover={cover}
        colors={colors}
        columns={columns}
        className={s.art}
      />
      <span className={s.words}>
        <strong className={clsx({ [s.long!]: period.period === "all" })}>
          {periodTitle(period.period)}
        </strong>
        <span>
          {period.topArtist.name}
          <br />
          {formatMinutes(period.ms)} minutes
          {period.running && period.period !== "all" && " so far"}
        </span>
      </span>
    </span>
  );
}
