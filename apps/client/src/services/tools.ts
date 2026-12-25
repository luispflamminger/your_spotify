import { SpotifyImage } from "./types";

const NO_DATA_IMAGE = "/no_data_faded.png";
const PIXEL_RATIO = window.devicePixelRatio ?? 1;

export function getAtLeastImage(images: SpotifyImage[], size: number) {
  const realSize = size * PIXEL_RATIO;
  const sorted = [...images].sort(
    (a, b) => a.width + a.height - (b.width + b.height),
  );
  return (
    sorted.find((s) => s.width > realSize && s.height > realSize)?.url ??
    sorted[sorted.length - 1]?.url ??
    NO_DATA_IMAGE
  );
}

export const getApiEndpoint = () =>
  (window as any as { API_ENDPOINT: string }).API_ENDPOINT;

export const getSpotifyLogUrl = () => `${getApiEndpoint()}/oauth/spotify`;

export function noop() {}
