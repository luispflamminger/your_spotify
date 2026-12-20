import { Artist } from "../../database/schemas/artist";
import { logger } from "../logger";
import { wait } from "../misc";

// Spotify's oEmbed endpoint is for embedding players in web pages. It needs
// no access token and does not use the Web API quota. For an artist it gives
// the name and one picture, which is all that Spotify's Web API still gives
// for an artist in development mode, apart from more picture sizes.
const OEMBED_URL = "https://open.spotify.com/oembed";

// Spotify publishes no limit for the oEmbed endpoint: stay slow.
const MIN_REQUEST_INTERVAL_MS = 1000;
const REQUEST_TIMEOUT_MS = 10_000;
const MAX_ATTEMPTS = 3;
const DEFAULT_RETRY_AFTER_MS = 60_000;

interface OEmbedResponse {
  title?: string;
  thumbnail_url?: string;
  thumbnail_width?: number;
  thumbnail_height?: number;
}

let nextRequestAt = 0;

async function waitForRequestSlot() {
  const now = Date.now();
  const requestAt = Math.max(now, nextRequestAt);
  nextRequestAt = requestAt + MIN_REQUEST_INTERVAL_MS;
  if (requestAt > now) {
    await wait(requestAt - now);
  }
}

function artistFromOEmbed(id: string, data: OEmbedResponse): Artist {
  return {
    id,
    name: data.title ?? "",
    images: data.thumbnail_url
      ? [
          {
            url: data.thumbnail_url,
            width: data.thumbnail_width ?? 0,
            height: data.thumbnail_height ?? 0,
          },
        ]
      : [],
    genres: [],
    external_urls: { spotify: `https://open.spotify.com/artist/${id}` },
    href: `https://api.spotify.com/v1/artists/${id}`,
    type: "artist",
    uri: `spotify:artist:${id}`,
  };
}

/**
 * Gets an artist from Spotify's oEmbed endpoint. Returns undefined if
 * Spotify does not know the artist. Throws if the request fails.
 */
export async function getArtistFromOEmbed(id: string) {
  const url = new URL(OEMBED_URL);
  url.searchParams.set("url", `https://open.spotify.com/artist/${id}`);

  for (let attempt = 1; ; attempt += 1) {
    await waitForRequestSlot();
    const response = await fetch(url, {
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (response.status === 404) {
      return undefined;
    }
    if (response.ok) {
      const data = (await response.json()) as OEmbedResponse;
      if (!data.title) {
        throw new Error(`oEmbed gave no name for artist ${id}`);
      }
      return artistFromOEmbed(id, data);
    }
    if (response.status !== 429 || attempt >= MAX_ATTEMPTS) {
      throw new Error(
        `oEmbed request for artist ${id} failed with HTTP ${response.status}`,
      );
    }
    const retryAfterSeconds = Number(response.headers.get("retry-after"));
    const retryAfterMs =
      retryAfterSeconds > 0 ? retryAfterSeconds * 1000 : DEFAULT_RETRY_AFTER_MS;
    logger.warn(
      `oEmbed rate limit hit, retrying in ${Math.ceil(retryAfterMs / 1000)}s`,
    );
    await wait(retryAfterMs);
  }
}
