import { select } from "d3-selection";
import { zoom, zoomIdentity, ZoomBehavior } from "d3-zoom";
import { RefObject, useEffect, useRef } from "react";

/** First and last visible month. */
export type TimeWindow = [from: number, to: number];

const MIN_MONTHS = 6;

/**
 * Drag to move in time, and pinch or Ctrl + wheel to zoom. The wheel alone
 * scrolls the page, as everywhere else.
 */
export function useTimeZoom(
  svg: RefObject<SVGSVGElement | null>,
  {
    width,
    monthCount,
    window: [from, to],
    onWindow,
  }: {
    width: number;
    monthCount: number;
    window: TimeWindow;
    onWindow: (window: TimeWindow) => void;
  },
) {
  const behavior = useRef<ZoomBehavior<SVGSVGElement, unknown>>(null);
  const report = useRef(onWindow);
  useEffect(() => {
    report.current = onWindow;
  });

  useEffect(() => {
    if (!svg.current || width === 0) {
      return;
    }
    behavior.current = zoom<SVGSVGElement, unknown>()
      .scaleExtent([1, Math.max(1, monthCount / MIN_MONTHS)])
      .extent([
        [0, 0],
        [width, 1],
      ])
      .translateExtent([
        [0, 0],
        [width, 1],
      ])
      .filter((event) =>
        event.type === "wheel" ? event.ctrlKey || event.metaKey : !event.button,
      )
      .on("zoom", ({ transform, sourceEvent }) => {
        // Changes that come from the page itself are known already.
        if (sourceEvent) {
          const months = monthCount / transform.k;
          const start = (-transform.x / width) * months;
          report.current([start, start + months]);
        }
      });
    select(svg.current).call(behavior.current).on("dblclick.zoom", null);
  }, [svg, width, monthCount]);

  useEffect(() => {
    if (svg.current && behavior.current) {
      const scale = monthCount / (to - from);
      select(svg.current).call(
        behavior.current.transform,
        zoomIdentity.translate((-from / (to - from)) * width, 0).scale(scale),
      );
    }
  }, [svg, width, monthCount, from, to]);
}

/** Zooms around the middle of the visible time. */
export function zoomBy(
  [from, to]: TimeWindow,
  factor: number,
  monthCount: number,
): TimeWindow {
  const months = Math.min(
    monthCount,
    Math.max(MIN_MONTHS, (to - from) / factor),
  );
  const start = Math.max(
    0,
    Math.min(monthCount - months, (from + to) / 2 - months / 2),
  );
  return [start, start + months];
}
