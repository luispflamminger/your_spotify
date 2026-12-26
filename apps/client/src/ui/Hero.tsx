import { ReactNode } from "react";

import s from "./Hero.module.css";

interface HeroProps {
  /** The main number of the page. */
  value: ReactNode;
  /** What the number counts, for example "hours of music". */
  unit: ReactNode;
  /** One sentence that gives the number a meaning. */
  detail?: ReactNode;
  /** A few <Stat>. */
  facts?: ReactNode;
  /** A chart next to the number. */
  children?: ReactNode;
}

/** The one strong statement at the top of a page. */
export function Hero({ value, unit, detail, facts, children }: HeroProps) {
  return (
    <section className={s.root}>
      <div>
        <p className={s.value}>
          {value} <span>{unit}</span>
        </p>
        {detail && <p className={s.detail}>{detail}</p>}
        {facts && <div className={s.facts}>{facts}</div>}
      </div>
      {children}
    </section>
  );
}
