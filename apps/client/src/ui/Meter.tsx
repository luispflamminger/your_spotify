import { ReactNode, useId } from "react";

import { formatShare } from "./format";

import s from "./Meter.module.css";

interface MeterProps {
  label: ReactNode;
  /** From 0 to 1. */
  share: number;
}

/** A labelled share of a whole. */
export function Meter({ label, share }: MeterProps) {
  const id = useId();
  // "100%" must mean that nothing is left.
  const text = share < 1 && share >= 0.995 ? ">99%" : formatShare(share);
  return (
    <div className={s.root}>
      <span id={id}>{label}</span>
      <span className={s.value}>{text}</span>
      <div
        className={s.track}
        role="meter"
        aria-labelledby={id}
        aria-valuemin={0}
        aria-valuemax={1}
        aria-valuenow={share}
        aria-valuetext={text}>
        <div style={{ width: `${share * 100}%` }} />
      </div>
    </div>
  );
}
