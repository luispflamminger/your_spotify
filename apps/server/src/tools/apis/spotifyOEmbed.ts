import { Artist } from "../../database/schemas/artist";
import { SpotifyImage } from "../../database/schemas/types";
import { logger } from "../logger";
import { wait } from "../misc";

// Spotify's oEmbed endpoint is for embedding players in web pages. It needs
// no access token and does not use the Web API quota. For an artist it gives
// the name and one picture, which is all that Spotify's Web API still gives
// for an artist in development mode, apart from more picture sizes. For a
// track it gives the cover of the album.
const OEMBED_URL = "https://open.spotify.com/oembed";

// Spotify publishes no limit for the oEmbed endpoint: stay slow.
const MIN_REQUEST_INTERVAL_MS = 1000;
const REQUEST_TIMEOUT_MS = 10_000;
const MAX_ATTEMPTS = 3;
// Wait after a rate limit. Callers such as play recording cannot wait long,
// so a longer Retry-After is cut to this.
const MAX_RETRY_AFTER_MS = 60_000;
const SERVER_ERROR_RETRY_MS = 5_000;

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

// The beginning of the image ID says the size of a cover.
const COVER_ID = /\/ab67616d[0-9a-f]{8}([0-9a-f]{24})$/;
const COVER_SIZES = [
  { prefix: "ab67616d0000b273", size: 640 },
  { prefix: "ab67616d00001e02", size: 300 },
  { prefix: "ab67616d00004851", size: 64 },
];

/** Returns the cover in all sizes that albums of the Web API have. */
function coverFromOEmbed(data: OEmbedResponse): SpotifyImage[] {
  if (!data.thumbnail_url) {
    return [];
  }
  const image = COVER_ID.exec(data.thumbnail_url)?.[1];
  if (!image) {
    return [
      {
        url: data.thumbnail_url,
        width: data.thumbnail_width ?? 0,
        height: data.thumbnail_height ?? 0,
      },
    ];
  }
  return COVER_SIZES.map(({ prefix, size }) => ({
    url: `https://i.scdn.co/image/${prefix}${image}`,
    width: size,
    height: size,
  }));
}

/**
 * Gets an artist from Spotify's oEmbed endpoint. Returns undefined if
 * Spotify does not know the artist. Throws if the request fails.
 */
export async function getArtistFromOEmbed(id: string) {
  const data = await requestOEmbed("artist", id);
  if (data && !data.title) {
    throw new Error(`oEmbed gave no name for artist ${id}`);
  }
  return data && artistFromOEmbed(id, data);
}

/** Like getArtistFromOEmbed, for the album cover of a track. */
export async function getTrackCoverFromOEmbed(trackId: string) {
  const data = await requestOEmbed("track", trackId);
  return data && coverFromOEmbed(data);
}

async function requestOEmbed(
  type: "artist" | "track",
  id: string,
): Promise<OEmbedResponse | undefined> {
  const url = new URL(OEMBED_URL);
  url.searchParams.set("url", `https://open.spotify.com/${type}/${id}`);

  for (let attempt = 1; ; attempt += 1) {
    await waitForRequestSlot();
    const response = await fetch(url, {
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (response.status === 404) {
      await response.body?.cancel();
      return undefined;
    }
    if (response.ok) {
      return (await response.json()) as OEmbedResponse;
    }
    await response.body?.cancel();
    const retryable = response.status === 429 || response.status >= 500;
    if (!retryable || attempt >= MAX_ATTEMPTS) {
      throw new Error(
        `oEmbed request for ${type} ${id} failed with HTTP ${response.status}`,
      );
    }
    const retryAfterSeconds = Number(response.headers.get("retry-after"));
    const retryAfterMs = Math.min(
      retryAfterSeconds > 0
        ? retryAfterSeconds * 1000
        : response.status === 429
          ? MAX_RETRY_AFTER_MS
          : SERVER_ERROR_RETRY_MS,
      MAX_RETRY_AFTER_MS,
    );
    // Delay all oEmbed requests, not only this one.
    nextRequestAt = Math.max(nextRequestAt, Date.now() + retryAfterMs);
    logger.warn(
      `oEmbed request for ${type} ${id} failed with HTTP ${response.status}, retrying in ${Math.ceil(retryAfterMs / 1000)}s`,
    );
  }
}
