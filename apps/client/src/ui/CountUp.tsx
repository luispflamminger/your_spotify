import { animate, useReducedMotion } from "motion/react";
import { useEffect, useRef } from "react";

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
  const reduced = useReducedMotion();

  useEffect(() => {
    formatRef.current = format;
  });

  useEffect(() => {
    const controls = animate(shown.current, value, {
      duration: reduced ? 0 : seconds,
      ease: [0.2, 0.8, 0.2, 1],
      onUpdate: (current) => {
        shown.current = current;
        if (ref.current) {
          ref.current.textContent = formatRef.current(current);
        }
      },
    });
    return () => controls.stop();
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
