import { select } from "d3-selection";
import { zoom, zoomIdentity, ZoomBehavior, ZoomTransform } from "d3-zoom";
import { useEffect, useRef, useState } from "react";

/**
 * Drag to move, and pinch or Ctrl + wheel to zoom. As long as everything is
 * visible, one finger scrolls the page and does not get caught in the chart.
 */
export function usePanZoom({
  width,
  height,
  maxScale,
}: {
  width: number;
  height: number;
  maxScale: number;
}) {
  const ref = useRef<SVGSVGElement>(null);
  const behavior = useRef<ZoomBehavior<SVGSVGElement, unknown>>(null);
  const [transform, setTransform] = useState<ZoomTransform>(zoomIdentity);

  useEffect(() => {
    const svg = ref.current!;
    behavior.current = zoom<SVGSVGElement, unknown>()
      .scaleExtent([1, maxScale])
      .extent([
        [0, 0],
        [width, height],
      ])
      .translateExtent([
        [0, 0],
        [width, height],
      ])
      .filter((event) =>
        event.type === "wheel" ? event.ctrlKey || event.metaKey : !event.button,
      )
      .on("zoom", (event) => setTransform(event.transform));
    select(svg).call(behavior.current);
  }, [width, height, maxScale]);

  useEffect(() => {
    ref.current!.style.touchAction = transform.k > 1 ? "none" : "pan-y";
  }, [transform.k]);

  return {
    ref,
    transform,
    zoomBy: (factor: number) =>
      behavior.current?.scaleBy(select(ref.current!), factor),
  };
}
