import { chunk } from "../misc";
import { OpenDataClient, OpenDataError } from "./openDataClient";

const API = "https://api.listenbrainz.org/1";
const LABS = "https://labs.api.listenbrainz.org";
// One client for both hosts: an application may send one request per second to
// the whole service, and a refusal of one host counts for the other, too.
const client = new OpenDataClient("", {
  intervalMs: 1000,
  // It sometimes answers "bad gateway" for a few seconds.
  maxAttempts: 6,
});

/** The most IDs or songs in one request of the labs API. */
export const LISTENBRAINZ_BATCH = 100;
/** The answers with tags and links are slow to make. */
const DETAILS_BATCH = 50;

// The labs API has only a few precomputed variants. This one uses all
// listening sessions of about 20 years.
const SIMILARITY_ALGORITHM =
  "session_based_days_7500_session_300_contribution_5_threshold_10_limit_100_filter_True_skip_30";

/**
 * The labs API gives an empty list when it knows nothing. When the address
 * itself is gone, that is a failure and not an answer.
 */
async function askLabs<T>(path: string, json: unknown) {
  const rows = await client.get<T[]>(LABS + path, { json });
  if (!Array.isArray(rows)) {
    throw new OpenDataError(`ListenBrainz labs has no ${path}`);
  }
  return rows;
}

export interface ListenBrainzSong {
  artist: string;
  title: string;
}

export interface ListenBrainzRecording {
  /** Position of the song in the question. */
  index: number;
  artist_credit_name: string;
  recording_name: string;
  /** Several for a duo or a song with guests. */
  artist_mbids: string[];
}

/**
 * This song is part of each question. An answer without it is a failure, so it
 * says nothing about the other songs. A list without any match is normal, for
 * example when only artists are left that nobody knows.
 */
const KNOWN_SONG: ListenBrainzSong = {
  artist: "The Beatles",
  title: "Yesterday",
};

/** Finds songs in MusicBrainz by artist and title, up to 100 at once. */
export async function findListenBrainzRecordings(songs: ListenBrainzSong[]) {
  if (songs.length === 0) {
    return [];
  }
  const rows = await askLabs<ListenBrainzRecording>(
    "/acr-lookup/json",
    [...songs, KNOWN_SONG].map(({ artist, title }) => ({
      artist_credit_name: artist,
      recording_name: title,
    })),
  );
  if (!rows.some((row) => row.index === songs.length)) {
    throw new OpenDataError("ListenBrainz did not find a well-known song");
  }
  return rows.filter((row) => row.index < songs.length);
}

/** The countries of artists as ISO 3166-1 alpha-2 codes, by MusicBrainz ID. */
export async function getListenBrainzCountries(mbids: string[]) {
  if (mbids.length === 0) {
    return new Map<string, string>();
  }
  const rows = await askLabs<{
    artist_mbid: string;
    country_code: string | null;
  }>(
    "/artist-country-code-from-artist-mbid/json",
    mbids.map((mbid) => ({ artist_mbid: mbid })),
  );
  return new Map(
    rows.flatMap(({ artist_mbid, country_code }) =>
      country_code ? [[artist_mbid, country_code] as const] : [],
    ),
  );
}

export interface ListenBrainzArtist {
  artist_mbid: string;
  name: string;
  /** Country, or a smaller area such as a city. */
  area?: string;
  begin_year?: number;
  /** Links, for example "free streaming" to Deezer. */
  rels?: Record<string, string>;
  /** Tags and genres that MusicBrainz users gave, with their votes. */
  tag?: { artist?: { tag: string; count: number }[] };
}

/** Artist data and tags of MusicBrainz. */
export async function getListenBrainzArtists(mbids: string[]) {
  const artists: ListenBrainzArtist[] = [];
  for (const part of chunk(mbids, DETAILS_BATCH)) {
    artists.push(
      ...((await client.get<ListenBrainzArtist[]>(`${API}/metadata/artist/`, {
        params: { artist_mbids: part.join(","), inc: "artist tag" },
      })) ?? []),
    );
  }
  return artists;
}

export interface ListenBrainzSimilarArtist {
  artist_mbid: string;
  name: string;
  /** Number of listening sessions with both artists, not normalised. */
  score: number;
  reference_mbid: string;
}

/** Artists that ListenBrainz users play in the same listening sessions. */
export async function getListenBrainzSimilarArtists(mbids: string[]) {
  return mbids.length === 0
    ? []
    : askLabs<ListenBrainzSimilarArtist>("/similar-artists/json", [
        { artist_mbids: mbids, algorithm: SIMILARITY_ALGORITHM },
      ]);
}
