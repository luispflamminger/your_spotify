import { useEffect, useState } from "react";

import { RecapCover } from "../../../services/apis/recap";
import { SpotifyImage } from "../../../services/types";
import { getArtworkColors } from "../../../ui";
import { hash, Oklch, parseHsl, toHex } from "./color";

/** Hues that go well together, for artists without a picture. */
const HUES = [35, 265, 150, 350, 85, 230, 15, 305, 180, 60];

const smallest = (images: SpotifyImage[]) =>
  [...images].sort((a, b) => (a.width ?? 0) - (b.width ?? 0))[0]?.url;

/** The colours of a picture, strongest first. Nothing if there is none. */
export async function colorsOf(images: SpotifyImage[]): Promise<Oklch[]> {
  const url = smallest(images);
  return url ? (await getArtworkColors(url)).map(parseHsl) : [];
}

export interface CoverColors {
  ground: string;
  ink: string;
  artists: string[];
}

const fallbackColor = (name: string): Oklch => ({
  l: 0.6,
  c: 0.16,
  h: HUES[Math.floor(hash(name) * HUES.length)]!,
});

/** Turns the main colours of the artists into a set that works together. */
function mixCover(colors: Oklch[], period: string): CoverColors {
  const used: Oklch[] = [];
  const steps = [0.66, 0.5, 0.8, 0.58];
  for (const [index, color] of colors.entries()) {
    let { h } = color;
    // Two artists with the same hue could not be told apart.
    while (
      used.some((other) => Math.abs(((other.h - h + 540) % 360) - 180) < 32)
    ) {
      h = (h + 47) % 360;
    }
    // Dark yellow and orange are brown.
    const isWarm = h > 45 && h < 125;
    used.push({
      l: isWarm ? 0.8 : steps[index % steps.length]!,
      c: Math.min(0.19, Math.max(0.135, color.c * 1.25)),
      h,
    });
  }
  const [first] = used;
  // Neighbouring years alternate between dark and light covers.
  const dark = Number(period.slice(0, 4)) % 3 !== 0;
  return {
    ground: toHex({ l: dark ? 0.23 : 0.93, c: 0.035, h: first?.h ?? 40 }),
    ink: toHex({ l: dark ? 0.96 : 0.2, c: 0.02, h: first?.h ?? 40 }),
    artists: used.map(toHex),
  };
}

/** So that a cover that appears again has its colours in the first frame. */
const known = new Map<string, CoverColors>();
const keyOf = (cover: RecapCover, period: string) =>
  [period, ...cover.artists.map(({ name }) => name)].join("\n");

async function loadCoverColors(cover: RecapCover, period: string) {
  const colors = await Promise.all(
    cover.artists.map(
      async ({ name, images }) =>
        (await colorsOf(images).catch(() => []))[0] ?? fallbackColor(name),
    ),
  );
  const mixed = mixCover(colors, period);
  known.set(keyOf(cover, period), mixed);
  return mixed;
}

/** The colours of a cover: first from the names, then from the pictures. */
export function useCoverColors(cover: RecapCover, period: string) {
  const [colors, setColors] = useState(
    () =>
      known.get(keyOf(cover, period)) ??
      mixCover(
        cover.artists.map(({ name }) => fallbackColor(name)),
        period,
      ),
  );
  useEffect(() => {
    let active = true;
    void loadCoverColors(cover, period).then((loaded) => {
      if (active) {
        setColors(loaded);
      }
    });
    return () => {
      active = false;
    };
  }, [cover, period]);
  return colors;
}

const TILE = 100;

// The corner from which a shape grows follows the sun: the morning comes from
// the left, noon from the top and the evening from the right.
function corner(hour: number) {
  const quarter = Math.floor(((hour + 21) % 24) / 6);
  return [
    { x: 0, y: 1 },
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 1, y: 1 },
  ][quarter]!;
}

function Tile({
  tile,
  size,
  colors,
}: {
  tile: RecapCover["tiles"][number];
  /** From 0 to 1. */
  size: number;
  colors: CoverColors;
}) {
  if (tile.hour === null) {
    return (
      <circle
        cx={TILE / 2}
        cy={TILE / 2}
        r="4"
        fill={colors.ink}
        opacity="0.35"
      />
    );
  }
  const { x, y } = corner(tile.hour);
  const radius = TILE * (0.24 + 0.76 * size);
  const fill = tile.artist === null ? colors.ink : colors.artists[tile.artist];
  // A quarter of a circle in the corner.
  // With an inner radius, it is a ring. Nothing is painted over with the ground,
  // because that leaves thin lines at the edges.
  const quarter = (r: number, inner = 0): string => {
    if (inner > 0) {
      return quarter(r) + quarter(inner);
    }
    const [cx, cy] = [x * TILE, y * TILE];
    const [dx, dy] = [x === 0 ? r : -r, y === 0 ? r : -r];
    const sweep = x === y ? 1 : 0;
    return `M${cx} ${cy}H${cx + dx}A${r} ${r} 0 0 ${sweep} ${cx} ${cy + dy}Z`;
  };
  const next = colors.artists[((tile.artist ?? 0) + 1) % colors.artists.length];
  return (
    <>
      <path
        d={quarter(radius, size > 0.45 ? radius * 0.52 : 0)}
        fillRule="evenodd"
        fill={fill}
        opacity={tile.artist === null ? 0.5 : 1}
      />
      {size > 0.8 && (
        <path
          d={quarter(radius * 0.52, radius * 0.2)}
          fillRule="evenodd"
          fill={next}
        />
      )}
    </>
  );
}

interface CoverArtProps {
  cover: RecapCover;
  colors: CoverColors;
  columns: number;
  /** "cover" fills the box and cuts off tiles. */
  fit?: "cover" | "contain";
  className?: string;
}

/**
 * Generated art: one tile per month (or day, or year). The size of a shape is
 * the listening time, its corner the time of day, its colour the artist who
 * was played most.
 */
export function CoverArt({
  cover,
  colors,
  columns,
  fit = "contain",
  className,
}: CoverArtProps) {
  const { tiles } = cover;
  const rows = Math.ceil(tiles.length / columns);
  const max = Math.max(...tiles.map((tile) => tile.ms), 1);
  return (
    <svg
      className={className}
      viewBox={`0 0 ${columns * TILE} ${rows * TILE}`}
      preserveAspectRatio={fit === "cover" ? "xMidYMid slice" : "xMidYMid"}
      aria-hidden>
      <rect width={columns * TILE} height={rows * TILE} fill={colors.ground} />
      {tiles.map((tile, index) => (
        <g
          key={tile.key}
          transform={`translate(${(index % columns) * TILE} ${Math.floor(index / columns) * TILE})`}>
          <Tile tile={tile} size={Math.sqrt(tile.ms / max)} colors={colors} />
        </g>
      ))}
    </svg>
  );
}
