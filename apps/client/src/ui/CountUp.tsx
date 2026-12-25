import { useEffect, useRef } from "react";

import { useMediaQuery } from "../services/hooks/hooks";

interface CountUpProps {
  value: number;
  format: (value: number) => string;
  seconds?: number;
}

/** A number that rolls up to its value once, for the main figure of a page. */
export function CountUp({ value, format, seconds = 0.9 }: CountUpProps) {
  const ref = useRef<HTMLSpanElement>(null);
  const shown = useRef(0);
  const formatRef = useRef(format);
  const reduced = useMediaQuery("(prefers-reduced-motion: reduce)");

  useEffect(() => {
    formatRef.current = format;
  });

  useEffect(() => {
    const from = shown.current;
    const start = performance.now();
    let frame = 0;
    function step(now: number) {
      const progress = reduced
        ? 1
        : Math.min(1, Math.max(0, now - start) / (seconds * 1000));
      // Fast at first, then slower and slower.
      const eased = 1 - (1 - progress) ** 4;
      shown.current = progress === 1 ? value : from + (value - from) * eased;
      if (ref.current) {
        ref.current.textContent = formatRef.current(shown.current);
      }
      if (progress < 1) {
        frame = requestAnimationFrame(step);
      }
    }
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [value, seconds, reduced]);

  // The first render has the real value, for screen readers and tests.
  return (
    <span aria-label={format(value)}>
      <span ref={ref} aria-hidden>
        {format(value)}
      </span>
    </span>
  );
}
