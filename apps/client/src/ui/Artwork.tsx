import clsx from "clsx";
import { useState } from "react";

import { initialOf } from "../services/bidi";
import { getAtLeastImage } from "../services/tools";
import { SpotifyImage } from "../services/types";

import s from "./Artwork.module.css";

interface ArtworkProps {
  /** The sizes of a picture, or the address of the only one. */
  images: SpotifyImage[] | string | null | undefined;
  /** Name of the album, artist or playlist. Used for the fallback. */
  name: string;
  /** Width in pixels, or "fill" for the width of the parent. */
  size?: number | "fill";
  /** Artists are round, everything else is square. */
  round?: boolean;
  className?: string;
  /** Load at once: for the main picture of a page. */
  eager?: boolean;
}

function hue(text: string) {
  let hash = 7;
  for (const character of text) {
    hash = (hash * 31 + character.codePointAt(0)!) % 360;
  }
  return hash;
}

/** A cover or portrait. Without an image, it draws a sleeve from the name. */
export function Artwork({
  images,
  name,
  size = 48,
  round,
  className,
  eager,
}: ArtworkProps) {
  const [failedUrl, setFailedUrl] = useState<string>();
  const pixels = size === "fill" ? 320 : size;
  const url =
    typeof images === "string"
      ? images
      : images?.length
        ? getAtLeastImage(images, pixels)
        : undefined;
  const style = size === "fill" ? undefined : { width: size, height: size };
  const classes = clsx(
    s.root,
    { [s.round!]: round, [s.fill!]: size === "fill" },
    className,
  );

  if (!url || url === failedUrl) {
    const base = hue(name);
    return (
      <span
        className={clsx(classes, s.fallback)}
        style={{
          ...style,
          background: `conic-gradient(from ${base}deg at 70% 30%, hsl(${base} 45% 38%), hsl(${(base + 50) % 360} 50% 28%), hsl(${base} 45% 38%))`,
        }}
        aria-hidden>
        {initialOf(name)}
      </span>
    );
  }
  return (
    <img
      className={classes}
      style={style}
      src={url}
      alt=""
      loading={eager ? "eager" : "lazy"}
      decoding="async"
      onError={() => setFailedUrl(url)}
    />
  );
}
