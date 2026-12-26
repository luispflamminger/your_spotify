import { CSSProperties } from "react";

import { contrast, Oklch, toHex } from "./color";

/** The colours of one slide: a ground, an ink and two colours for the rest. */
export interface World {
  ground: string;
  ink: string;
  /** Readable on the ground, also for text. */
  accent: string;
  /** For areas only. */
  second: string;
  dark: boolean;
}

const world = (
  ground: string,
  ink: string,
  accent: string,
  second: string,
  dark: boolean,
): World => ({ ground, ink, accent, second, dark });

export const WORLDS = {
  night: world("#14100e", "#f7f1ec", "#ff7f55", "#ffcf4a", true),
  ember: world("#ff6b3d", "#210b04", "#5a1002", "#ffd9a8", false),
  paper: world("#f3eadf", "#1f1814", "#b8320c", "#2540d8", false),
  cobalt: world("#2233c4", "#f6f1ff", "#ffd65c", "#ff8a66", true),
  butter: world("#ffcb42", "#26170a", "#8f1f05", "#2b2bc4", false),
  moss: world("#0f3d32", "#eaf6df", "#ffc24a", "#ff8e7a", true),
  plum: world("#3b1237", "#ffe9ee", "#ff93b8", "#ffcf4a", true),
  rose: world("#ffb5c4", "#390a1b", "#8c0f2a", "#3b2bb8", false),
  sky: world("#a5d3ff", "#0d1a3b", "#a32406", "#27309e", false),
  mint: world("#bce7cd", "#0b2a21", "#a32a10", "#3a2ca8", false),
} satisfies Record<string, World>;

export type WorldName = keyof typeof WORLDS;

const MIN_CONTRAST = 4.6;

/** Changes the lightness step by step until text in this colour is readable. */
function readable(color: Oklch, ground: string, lighter: boolean) {
  let { l } = color;
  let hex = toHex(color);
  while (contrast(hex, ground) < MIN_CONTRAST && l > 0 && l < 1) {
    l += lighter ? 0.02 : -0.02;
    hex = toHex({ ...color, l });
  }
  return hex;
}

/**
 * A world from the colours of a cover. "deep" is dark and calm, "vivid" is as
 * strong as the cover.
 */
export function worldFrom(colors: Oklch[], mood: "deep" | "vivid"): World {
  const [main, other = { ...main!, h: (main!.h + 150) % 360 }] = colors;
  const dark = mood === "deep" || main!.l < 0.5;
  // Grey covers stay calm.
  const chroma = Math.min(0.2, Math.max(main!.c, 0.03));
  // Yellow is only yellow when it is bright; darker, it turns into khaki.
  const isYellow = main!.h > 75 && main!.h < 120;
  const ground = toHex(
    mood === "deep"
      ? { l: 0.24, c: Math.min(chroma, 0.075), h: main!.h }
      : {
          l: dark ? 0.42 : isYellow ? 0.86 : 0.76,
          c: Math.min(Math.max(chroma * 1.3, 0.11), 0.18),
          h: main!.h,
        },
  );
  const accentHue =
    Math.abs(((other.h - main!.h + 540) % 360) - 180) < 25
      ? (main!.h + 60) % 360
      : other.h;
  return {
    ground,
    ink: readable({ l: dark ? 0.96 : 0.2, c: 0.025, h: main!.h }, ground, dark),
    accent: readable(
      { l: dark ? 0.8 : 0.36, c: 0.15, h: accentHue },
      ground,
      dark,
    ),
    second: toHex({ l: dark ? 0.6 : 0.55, c: 0.17, h: main!.h }),
    dark,
  };
}

export const worldStyle = ({ ground, ink, accent, second }: World) =>
  ({
    "--ground": ground,
    "--type": ink,
    "--pop": accent,
    "--fill": second,
  }) as CSSProperties;
