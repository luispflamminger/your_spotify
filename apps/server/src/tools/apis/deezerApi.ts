import { OpenDataClient, OpenDataError } from "./openDataClient";

const client = new OpenDataClient("https://api.deezer.com", {
  intervalMs: 1000,
  maxAttempts: 4,
});

export interface DeezerArtist {
  id: number;
  name: string;
}

export interface DeezerTrack {
  id: number;
  title: string;
  /** Without additions such as "(feat. X)". */
  title_short: string;
  isrc?: string;
  duration: number;
  /** Popularity, up to about 1,000,000. */
  rank: number;
  artist: DeezerArtist;
}

// Deezer gives genre names in the language of the server's country.
const GENRE_NAMES: Record<number, string> = {
  132: "pop",
  116: "rap",
  152: "rock",
  113: "dance",
  165: "r&b",
  85: "alternative",
  106: "electronic",
  466: "folk",
  144: "reggae",
  129: "jazz",
  84: "country",
  98: "classical",
  173: "soundtrack",
  464: "heavy metal",
  169: "soul & funk",
  2: "african music",
  16: "asian music",
  153: "blues",
  75: "brazilian music",
  81: "indian music",
  197: "latin music",
};

// Deezer answers some errors with status 200 and an error object.
const NO_DATA = 800;

async function getList<T>(path: string, params: Record<string, string>) {
  const result = await client.get<{
    data?: T[];
    error?: { code: number; message: string };
  }>(path, { params });
  if (result?.error && result.error.code !== NO_DATA) {
    throw new OpenDataError(`Deezer: ${result.error.message}`);
  }
  return result?.data ?? [];
}

const quote = (text: string) => `"${text.replace(/"/g, " ")}"`;

export function searchDeezerTracks(title: string, artist: string) {
  return getList<DeezerTrack>("/search", {
    q: `artist:${quote(artist)} track:${quote(title)}`,
    limit: "10",
  });
}

export function getDeezerRelatedArtists(artistId: string) {
  return getList<DeezerArtist>(`/artist/${artistId}/related`, { limit: "25" });
}

/** Popular tracks of an artist with their ISRC, the most popular first. */
export async function getDeezerPopularTracks(artist: DeezerArtist) {
  // The list of top tracks has no ISRC, but the search has it.
  const tracks = await getList<DeezerTrack>("/search", {
    q: `artist:${quote(artist.name)}`,
    order: "RANKING",
    limit: "25",
  });
  return tracks
    .filter((track) => track.artist.id === artist.id)
    .sort((a, b) => b.rank - a.rank);
}

/** The genres of an artist's albums, with the number of albums. */
export async function getDeezerAlbumGenres(artistId: string) {
  const albums = await getList<{ genre_id: number }>(
    `/artist/${artistId}/albums`,
    { limit: "50" },
  );
  const counts = new Map<string, number>();
  for (const { genre_id } of albums) {
    const name = GENRE_NAMES[genre_id];
    if (name) {
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
  }
  return [...counts].map(([name, count]) => ({ name, count }));
}
