import { useEffect, useState } from "react";

const SAMPLE_SIZE = 24;
const HUE_BUCKETS = 18;
const cache = new Map<string, Promise<string[]>>();

function rgbToHsl(r: number, g: number, b: number) {
  const max = Math.max(r, g, b) / 255;
  const min = Math.min(r, g, b) / 255;
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) {
    return [0, 0, l] as const;
  }
  const s = d / (1 - Math.abs(2 * l - 1));
  const [R, G, B] = [r / 255, g / 255, b / 255];
  const h =
    max === R
      ? ((G - B) / d + 6) % 6
      : max === G
        ? (B - R) / d + 2
        : (R - G) / d + 4;
  return [h * 60, s, l] as const;
}

async function extract(url: string) {
  const image = new Image();
  image.crossOrigin = "anonymous";
  image.src = url;
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = SAMPLE_SIZE;
  canvas.height = SAMPLE_SIZE;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) {
    return [];
  }
  context.drawImage(image, 0, 0, SAMPLE_SIZE, SAMPLE_SIZE);
  const { data } = context.getImageData(0, 0, SAMPLE_SIZE, SAMPLE_SIZE);
  const buckets = Array.from({ length: HUE_BUCKETS }, () => ({
    weight: 0,
    h: 0,
    s: 0,
    l: 0,
  }));
  for (let i = 0; i < data.length; i += 4) {
    const [h, s, l] = rgbToHsl(data[i]!, data[i + 1]!, data[i + 2]!);
    // Colourful, medium-bright pixels say most about a cover.
    const weight = s * (1 - Math.abs(2 * l - 1)) + 0.01;
    const bucket = buckets[Math.floor((h / 360) * HUE_BUCKETS) % HUE_BUCKETS]!;
    bucket.weight += weight;
    bucket.h += h * weight;
    bucket.s += s * weight;
    bucket.l += l * weight;
  }
  return buckets
    .filter((bucket) => bucket.weight > 1)
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 3)
    .map(({ weight, h, s, l }) => {
      // Keep the colour usable as light on both themes.
      const saturation = Math.min(0.85, Math.max(0.35, s / weight));
      const lightness = Math.min(0.62, Math.max(0.42, l / weight));
      return `hsl(${Math.round(h / weight)} ${Math.round(saturation * 100)}% ${Math.round(lightness * 100)}%)`;
    });
}

/** The up to three strongest colours of a cover, strongest first. */
export function getArtworkColors(url: string) {
  let colors = cache.get(url);
  if (!colors) {
    colors = extract(url).catch(() => []);
    cache.set(url, colors);
  }
  return colors;
}

export function useArtworkColors(url: string | undefined) {
  const [colors, setColors] = useState<string[]>([]);
  useEffect(() => {
    if (!url) {
      setColors([]);
      return undefined;
    }
    let active = true;
    void getArtworkColors(url).then((result) => {
      if (active) {
        setColors(result);
      }
    });
    return () => {
      active = false;
    };
  }, [url]);
  return colors;
}
