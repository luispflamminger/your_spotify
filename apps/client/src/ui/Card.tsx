import clsx from "clsx";
import { ReactNode } from "react";

import s from "./Card.module.css";

interface CardProps {
  title?: ReactNode;
  actions?: ReactNode;
  className?: string;
  /** No inner space, for lists and charts that reach the edge. */
  flush?: boolean;
  children: ReactNode;
}

/** A box for one self-contained thing. Do not put cards into cards. */
export function Card({
  title,
  actions,
  className,
  flush,
  children,
}: CardProps) {
  return (
    <section className={clsx(s.root, { [s.flush!]: flush }, className)}>
      {(title || actions) && (
        <div className={s.header}>
          {title && <h3>{title}</h3>}
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}

/** Lays cards out in as many equal columns as fit. */
export function CardGrid({
  min = 280,
  children,
}: {
  min?: number;
  children: ReactNode;
}) {
  return (
    <div
      className={s.grid}
      style={{
        gridTemplateColumns: `repeat(auto-fill, minmax(min(${min}px, 100%), 1fr))`,
      }}>
      {children}
    </div>
  );
}

interface StatProps {
  label: ReactNode;
  value: ReactNode;
  /** Context for the number, for example a comparison. */
  detail?: ReactNode;
  trend?: "up" | "down";
  size?: "md" | "lg";
}

export function Stat({ label, value, detail, trend, size = "md" }: StatProps) {
  return (
    <div className={s.stat}>
      <span className={s.statlabel}>{label}</span>
      <span className={clsx(s.statvalue, { [s.statlarge!]: size === "lg" })}>
        {value}
      </span>
      {detail && (
        <span className={s.statdetail}>
          {trend && (
            <span className={s[trend]} aria-hidden>
              {trend === "up" ? "▲ " : "▼ "}
            </span>
          )}
          {detail}
        </span>
      )}
    </div>
  );
}
