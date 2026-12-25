import { OpenDataClient } from "./openDataClient";

const client = new OpenDataClient("https://api.listenbrainz.org/1", {
  intervalMs: 1000,
  maxAttempts: 4,
});
const labsClient = new OpenDataClient("https://labs.api.listenbrainz.org", {
  intervalMs: 1000,
  maxAttempts: 4,
});

// The labs API has only a few precomputed variants. This one uses all
// listening sessions of about 20 years.
const SIMILARITY_ALGORITHM =
  "session_based_days_7500_session_300_contribution_5_threshold_10_limit_100_filter_True_skip_30";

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

/** Artist data and tags of MusicBrainz, for many artists in one request. */
export async function getListenBrainzArtists(mbids: string[]) {
  if (mbids.length === 0) {
    return [];
  }
  return (
    (await client.get<ListenBrainzArtist[]>("/metadata/artist/", {
      params: { artist_mbids: mbids.join(","), inc: "artist tag" },
    })) ?? []
  );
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
  if (mbids.length === 0) {
    return [];
  }
  return (
    (await labsClient.get<ListenBrainzSimilarArtist[]>(
      "/similar-artists/json",
      { json: [{ artist_mbids: mbids, algorithm: SIMILARITY_ALGORITHM }] },
    )) ?? []
  );
}
