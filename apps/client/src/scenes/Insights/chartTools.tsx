import {
  KeyboardEvent,
  PointerEvent,
  ReactNode,
  useEffect,
  useState,
} from "react";

import s from "./chartTools.module.css";

/** The width of an element, so that text in a chart is never scaled. */
export function useWidth() {
  const [element, ref] = useState<HTMLElement | null>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    if (!element) {
      return undefined;
    }
    const observer = new ResizeObserver(([entry]) =>
      setWidth(Math.round(entry!.contentRect.width)),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [element]);
  return [ref, width] as const;
}

/**
 * Which of `count` positions along the x axis the pointer or the keyboard is
 * at. The whole chart reacts, so thin marks are easy to reach with a finger.
 */
export function useScrubber(count: number, toIndex: (x: number) => number) {
  const [index, setIndex] = useState<number>();
  const clamp = (value: number) => Math.min(count - 1, Math.max(0, value));
  function track(event: PointerEvent<SVGSVGElement>) {
    const { left } = event.currentTarget.getBoundingClientRect();
    setIndex(clamp(Math.round(toIndex(event.clientX - left))));
  }
  return {
    index: index === undefined || index >= count ? undefined : index,
    handlers: {
      tabIndex: 0,
      onPointerMove: track,
      onPointerDown: track,
      onPointerLeave: () => setIndex(undefined),
      onBlur: () => setIndex(undefined),
      onKeyDown: (event: KeyboardEvent) => {
        const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
        if (step) {
          event.preventDefault();
          setIndex((now) =>
            now === undefined ? count - 1 : clamp(now + step),
          );
        }
      },
    },
  };
}

/** Tooltip with several rows. `x` is the position in a chart of `width`. */
export function ChartTip({
  x,
  width,
  title,
  children,
}: {
  x: number;
  width: number;
  title?: ReactNode;
  children?: ReactNode;
}) {
  // It moves to the other side of the finger, and never leaves the chart.
  const right = x > width / 2;
  return (
    <div
      className={s.tip}
      style={right ? { right: width - x + 12 } : { left: x + 12 }}
      role="status">
      {title && <strong>{title}</strong>}
      {children}
    </div>
  );
}

export function TipRow({
  color,
  value,
  children,
}: {
  color?: string;
  value: ReactNode;
  children: ReactNode;
}) {
  return (
    <span className={s.row}>
      {color && <i style={{ background: color }} />}
      <span>{children}</span>
      <b>{value}</b>
    </span>
  );
}

export function Legend({
  items,
}: {
  items: { label: ReactNode; color: string }[];
}) {
  return (
    <ul className={s.legend}>
      {items.map((item, index) => (
        <li key={index}>
          <i style={{ background: item.color }} />
          {item.label}
        </li>
      ))}
    </ul>
  );
}

/** The data of a chart for screen readers. */
export function DataList({ label, rows }: { label: string; rows: string[] }) {
  return (
    <ul className={s.hidden} aria-label={label}>
      {rows.map((row, index) => (
        <li key={index}>{row}</li>
      ))}
    </ul>
  );
}

export const seriesColor = (slot: number) => `var(--series-${slot})`;
export const OTHER_COLOR = "var(--line-strong)";
