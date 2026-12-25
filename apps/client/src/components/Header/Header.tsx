import { ReactNode } from "react";

import { PageInterval } from "../IntervalSelector/PageInterval";

import s from "./index.module.css";

interface HeaderProps {
  left?: ReactNode;
  right?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  hideInterval?: boolean;
}

/** The title of a page. New pages use <Page> from the ui folder instead. */
export default function Header({
  left,
  right,
  title,
  subtitle,
  hideInterval,
}: HeaderProps) {
  return (
    <header className={s.root}>
      {left}
      <div className={s.texts}>
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {right}
      {!hideInterval && <PageInterval />}
    </header>
  );
}
