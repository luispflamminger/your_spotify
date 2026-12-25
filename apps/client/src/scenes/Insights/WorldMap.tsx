import { Add, Remove } from "@mui/icons-material";
import { geoNaturalEarth1, geoPath, GeoProjection } from "d3-geo";
import { Feature, Polygon } from "geojson";
import { useEffect, useState } from "react";
import { feature } from "topojson-client";
import { GeometryCollection, Topology } from "topojson-specification";

import { Country } from "../../services/apis/insights";
import { Button, formatListening, formatPlural } from "../../ui";
import { ChartTip, DataList, Legend, useWidth } from "./chartTools";
import { usePanZoom } from "./usePanZoom";

import s from "./WorldMap.module.css";

/**
 * Countries of Natural Earth 1:110m (public domain), with ISO codes as IDs.
 * `smallCountries` has the centre of those that are too small for this scale.
 */
type World = Topology<{ countries: GeometryCollection }> & {
  smallCountries: Record<string, [longitude: number, latitude: number]>;
};

const HOUR_MS = 3_600_000;
// Home has a hundred times more music than a short trip. Steps of factor ten
// show both.
const STEPS = [
  { hours: 0, label: "Under 1 h", color: "var(--heat-1)" },
  { hours: 1, label: "1 – 10 h", color: "var(--heat-2)" },
  { hours: 10, label: "10 – 100 h", color: "var(--heat-3)" },
  { hours: 100, label: "Over 100 h", color: "var(--heat-4)" },
];
const colorOf = (ms: number) =>
  STEPS.findLast(({ hours }) => ms >= hours * HOUR_MS)!.color;

interface WorldMapProps {
  countries: Country[];
  home?: string;
  selected: string;
  onSelect: (code: string) => void;
  nameOf: (code: string) => string;
}

export function WorldMap(props: WorldMapProps) {
  const [world, setWorld] = useState<World>();
  const [failed, setFailed] = useState(false);
  const [box, width] = useWidth();
  useEffect(() => {
    fetch("/world.topojson")
      .then((response) => response.json())
      .then(setWorld)
      .catch(() => setFailed(true));
  }, []);
  // The list of countries says the same, so the page works without the map.
  return failed ? null : (
    <div ref={box} className={s.root} style={{ minHeight: heightOf(width) }}>
      {world && width > 0 && (
        <Countries {...props} key={width} world={world} width={width} />
      )}
    </div>
  );
}

const heightOf = (width: number) =>
  Math.round(Math.min(560, Math.max(260, width * 0.5)));

function Countries({
  world,
  width,
  countries,
  home,
  selected,
  onSelect,
  nameOf,
}: WorldMapProps & { world: World; width: number }) {
  const height = heightOf(width);
  const [active, setActive] = useState<string>();
  const land = feature(world, world.objects.countries);
  const byCode = new Map(countries.map((country) => [country.code, country]));
  const projection = geoNaturalEarth1().fitExtent(
    [
      [4, 4],
      [width - 4, height - 4],
    ],
    land,
  );
  const path = geoPath(projection);
  const { ref, transform, zoomBy } = usePanZoom({
    width,
    height,
    maxScale: 16,
  });
  const { k, x, y } = transform;

  const country = active ? byCode.get(active) : undefined;
  const events = (code: string) => ({
    onPointerEnter: () => setActive(code),
    onPointerLeave: () => setActive(undefined),
    onClick: () => {
      setActive(code);
      onSelect(code);
    },
  });
  const centers = new Map(
    [...byCode.keys()].map((code) => [code, centerOf(code)]),
  );
  function centerOf(code: string): [number, number] | undefined {
    const small = world.smallCountries[code];
    if (small) {
      return projection(small) ?? undefined;
    }
    const shape = land.features.find(({ id }) => id === code);
    return shape && mainlandCenter(shape, projection);
  }
  const labels = placeNames(countries, centers, { k, x, y }, width, height);
  const tip = active ? centers.get(active) : undefined;

  return (
    <figure className={s.map} aria-label="Countries where you listened">
      <svg
        ref={ref}
        width={width}
        height={height}
        role="img"
        aria-label="World map. The list below has the same countries.">
        <g transform={`translate(${x} ${y}) scale(${k})`}>
          {land.features.map((shape, index) => {
            const code = String(shape.id);
            const known = byCode.get(code);
            return (
              <path
                key={index}
                className={s.country}
                d={path(shape) ?? ""}
                data-played={known !== undefined}
                data-selected={code === selected}
                style={known && { fill: colorOf(known.ms) }}
                {...(known && events(code))}
              />
            );
          })}
          {countries.map(({ code, ms }) => {
            const center = world.smallCountries[code] && centers.get(code);
            return (
              center && (
                <circle
                  key={code}
                  className={s.small}
                  cx={center[0]}
                  cy={center[1]}
                  r={5 / k}
                  strokeWidth={1.5 / k}
                  data-selected={code === selected}
                  style={{ fill: colorOf(ms) }}
                  {...events(code)}
                />
              )
            );
          })}
        </g>
        {labels.map(({ code, left, top }) => (
          <text key={code} className={s.name} x={left} y={top}>
            {nameOf(code)}
            {code === home && " (home)"}
          </text>
        ))}
      </svg>
      {tip && country && (
        <ChartTip x={tip[0] * k + x} width={width} title={nameOf(active!)}>
          {formatListening(country.ms)}, {formatPlural(country.days, "day")}
        </ChartTip>
      )}
      <figcaption>
        <Legend items={STEPS} />
        <span className={s.zoom}>
          <Button
            size="sm"
            variant="ghost"
            icon={<Remove />}
            aria-label="Zoom out"
            onClick={() => zoomBy(0.5)}
          />
          <Button
            size="sm"
            variant="ghost"
            icon={<Add />}
            aria-label="Zoom in"
            onClick={() => zoomBy(2)}
          />
        </span>
      </figcaption>
      <DataList
        label="Countries"
        rows={countries.map(
          ({ code, ms, days }) =>
            `${nameOf(code)}: ${formatListening(ms)}, ${formatPlural(days, "day")}`,
        )}
      />
    </figure>
  );
}

/** Middle of the largest part, so that France is not in the Atlantic. */
function mainlandCenter(
  { geometry }: Feature,
  projection: GeoProjection,
): [number, number] {
  const path = geoPath(projection);
  if (geometry.type !== "MultiPolygon") {
    return path.centroid(geometry);
  }
  const parts = geometry.coordinates.map(
    (coordinates): Polygon => ({ type: "Polygon", coordinates }),
  );
  return path.centroid(
    parts.reduce((best, part) =>
      path.area(part) > path.area(best) ? part : best,
    ),
  );
}

/** Names of the countries with the most music, as far as they have room. */
function placeNames(
  countries: Country[],
  centers: Map<string, [number, number] | undefined>,
  { k, x, y }: { k: number; x: number; y: number },
  width: number,
  height: number,
) {
  const placed: { code: string; left: number; top: number }[] = [];
  const [minX, minY] = [width < 600 ? 72 : 100, 16];
  for (const { code } of countries) {
    const center = centers.get(code);
    if (!center) {
      continue;
    }
    const [left, top] = [center[0] * k + x, center[1] * k + y];
    const inside =
      left > 40 && left < width - 40 && top > 12 && top < height - 12;
    const free = placed.every(
      (other) =>
        Math.abs(other.left - left) > minX || Math.abs(other.top - top) > minY,
    );
    if (inside && free) {
      placed.push({ code, left, top });
    }
  }
  return placed;
}
