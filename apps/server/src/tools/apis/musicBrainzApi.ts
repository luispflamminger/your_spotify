import { OpenDataClient } from "./openDataClient";

// MusicBrainz allows one request per second. It answers "busy" to many
// anonymous requests at peak times, so more attempts are normal.
const client = new OpenDataClient("https://musicbrainz.org/ws/2", {
  intervalMs: 1200,
  // It is often too busy for most requests, for minutes.
  maxAttempts: 12,
});

export interface MusicBrainzArtist {
  id: string;
  name: string;
  /** ISO 3166-1 alpha-2 code. */
  country?: string | null;
  disambiguation?: string;
}

interface UrlEntry {
  resource: string;
  relations?: { artist?: MusicBrainzArtist }[];
}

/** Finds the artists that MusicBrainz links to web pages, by page URL. */
export async function getMusicBrainzArtistsByUrl(urls: string[]) {
  const artists = new Map<string, MusicBrainzArtist>();
  if (urls.length === 0) {
    return artists;
  }
  const result = await client.get<UrlEntry | { urls: UrlEntry[] }>("/url", {
    params: { resource: urls, inc: "artist-rels", fmt: "json" },
  });
  // The answer for a single URL has another shape.
  const entries = !result ? [] : "urls" in result ? result.urls : [result];
  for (const { resource, relations } of entries) {
    const artist = relations?.find((relation) => relation.artist)?.artist;
    if (artist) {
      artists.set(resource, artist);
    }
  }
  return artists;
}

export interface MusicBrainzRecording {
  title: string;
  "artist-credit": { name: string; artist: MusicBrainzArtist }[];
}

const quote = (text: string) => `"${text.replace(/[\\"]/g, " ")}"`;

/** Finds recordings by title and artist name. */
export async function searchMusicBrainzRecordings(
  title: string,
  artist: string,
) {
  const result = await client.get<{ recordings: MusicBrainzRecording[] }>(
    "/recording",
    {
      params: {
        query: `recording:${quote(title)} AND artist:${quote(artist)}`,
        limit: "10",
        fmt: "json",
      },
    },
  );
  return result?.recordings ?? [];
}

/** Runs a search. The caller checks the format of the entries. */
export async function searchMusicBrainz(
  entity: "event" | "place" | "area",
  query: string,
): Promise<unknown[]> {
  const result = await client.get<Record<string, unknown[]>>(`/${entity}`, {
    params: { query, limit: "100", fmt: "json" },
  });
  return result?.[`${entity}s`] ?? [];
}
