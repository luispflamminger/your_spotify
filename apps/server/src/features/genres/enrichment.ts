import { Types } from "mongoose";

import {
  ArtistGenresModel,
  ArtistModel,
  ArtistSimilarityModel,
  InfosModel,
  LibraryPlaylistModel,
  LibraryItemModel,
  TrackModel,
} from "../../database/Models";
import {
  ArtistGenres,
  SimilarityEdge,
  SourceTag,
} from "../../database/schemas/genres";
import { HAS_NAME, UNKNOWN_NAME } from "../../spotify/unknownNames";
import {
  getDeezerAlbumGenres,
  getDeezerRelatedArtists,
  searchDeezerTracks,
} from "../../tools/apis/deezerApi";
import {
  findListenBrainzRecordings,
  getListenBrainzArtists,
  getListenBrainzCountries,
  getListenBrainzSimilarArtists,
  LISTENBRAINZ_BATCH,
  ListenBrainzArtist,
} from "../../tools/apis/listenBrainzApi";
import { RefusedError } from "../../tools/apis/openDataClient";
import {
  getWikidataArtists,
  WikidataArtist,
  WikidataKey,
} from "../../tools/apis/wikidataApi";
import { logger } from "../../tools/logger";
import { chunk, uniq, uniqBy, wait } from "../../tools/misc";
import { directGenres, isSpecific } from "./derive";
import { identifyBySongs } from "./identify";
import { isSameName, isSameTitle } from "./matching";
import { toCountry } from "./scenes";

/** The requests that the enrichment makes. Tests replace them. */
export const sources = {
  getDeezerAlbumGenres,
  getDeezerRelatedArtists,
  searchDeezerTracks,
  findListenBrainzRecordings,
  getListenBrainzArtists,
  getListenBrainzCountries,
  getListenBrainzSimilarArtists,
  getWikidataArtists,
};
export type Sources = typeof sources;

const refuse = async () => {
  throw new RefusedError("ListenBrainz is left out");
};
/** The other sources, for a run in which ListenBrainz does not answer. */
const withoutListenBrainz = (api: Sources): Sources => ({
  ...api,
  findListenBrainzRecordings: refuse,
  getListenBrainzArtists: refuse,
  getListenBrainzCountries: refuse,
  getListenBrainzSimilarArtists: refuse,
});

/** Increase it when the sources change, so that all artists are asked again. */
const SOURCES_VERSION = 2;
const BATCH_SIZE = LISTENBRAINZ_BATCH;
/** Deezer needs several requests per artist, so results come in small steps. */
const DEEZER_BATCH_SIZE = 20;
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const RECHECK_DOWN_MS = 3 * HOUR_MS;
const RECHECK_REFUSED_MS = DAY_MS;
const RECHECK_FOUND_MS = 120 * DAY_MS;
const RECHECK_MISSED_MS = 7 * DAY_MS;
const MAX_RECHECK_MISSED_MS = 90 * DAY_MS;
const TITLES_PER_ARTIST = 3;
const MAX_EDGES = 60;
// Deezer gives similar artists in order, but without a score.
const DEEZER_RELATED_COUNT = 25;
/** How long to wait for a source that is down, and how often in one run. */
const OUTAGE_PAUSE_MS = 5.5 * 60 * 1000;
const MAX_PAUSES = 2;
/** After so many artists in a row without an answer, Deezer is down. */
const MAX_DEEZER_FAILURES = 3;

const isLocal = (artistId: string) => artistId.startsWith("local-");

interface Findings {
  artistId: string;
  name: string;
  /** The most played titles first. */
  titles: string[];
  /** What the database has from earlier checks. */
  stored?: Omit<ArtistGenres, "genres">;
  storedEdges: SimilarityEdge[];
  mbids: string[];
  deezerId?: string;
  wikidataId?: string;
  identity?: ArtistGenres["identity"];
  country?: string;
  beginYear?: number;
  tags: ArtistGenres["tags"];
  edges: SimilarityEdge[];
  /** Set when a source did not answer: when to ask all of them again. */
  retryMs?: number;
  /** ListenBrainz refused to answer. It is asked again when it does. */
  needsListenBrainz: boolean;
}

/** What happened to a question: "down" ends soon, "refused" does not. */
type Outcome = "answered" | "down" | "refused";

const worst = (outcomes: Outcome[]): Outcome =>
  outcomes.find((outcome) => outcome === "refused") ??
  outcomes.find((outcome) => outcome === "down") ??
  "answered";

/**
 * The played artists of all users in turns: first the favourite of each user,
 * then the second one of each. Else a new user would wait until the long
 * history of another user is done.
 */
async function getPlayedArtists() {
  const plays = await InfosModel.aggregate<{
    _id: { owner: Types.ObjectId; artistId: string };
  }>([
    {
      $group: {
        _id: { owner: "$owner", artistId: "$primaryArtistId" },
        plays: { $sum: 1 },
      },
    },
    { $sort: { plays: -1, "_id.artistId": 1 } },
  ]);
  const ranks = new Map<string, number>();
  return plays
    .map(({ _id: { owner, artistId } }) => {
      const rank = ranks.get(owner.toString()) ?? 0;
      ranks.set(owner.toString(), rank + 1);
      return { artistId, rank };
    })
    .sort((a, b) => a.rank - b.rank)
    .map(({ artistId }) => artistId);
}

/** All artists, the most played ones first, then the library and guests. */
async function getAllArtists() {
  const [played, guests, likedIds, playlists] = await Promise.all([
    getPlayedArtists(),
    InfosModel.distinct("artistIds"),
    LibraryItemModel.distinct("id", { kind: "track", removedAt: null }),
    LibraryPlaylistModel.distinct("items.id", { removedAt: null }),
  ]);
  const libraryArtists = await TrackModel.distinct("artists", {
    id: { $in: [...likedIds, ...playlists] },
  });
  return uniq([...played, ...libraryArtists, ...guests]).filter(Boolean);
}

/**
 * The artists to check now, the most important ones first: unknown ones,
 * those whose data is old, and those that an older version of the app checked.
 */
export async function getArtistsToCheck(now = new Date()) {
  const [all, done, unnamed] = await Promise.all([
    getAllArtists(),
    ArtistGenresModel.distinct("artistId", {
      nextCheckAt: { $gt: now },
      version: SOURCES_VERSION,
    }),
    // Nobody can look them up. They get their turn when they have a name.
    ArtistModel.distinct("id", { name: UNKNOWN_NAME }),
  ]);
  const skip = new Set([...done, ...unnamed]);
  return all.filter((id) => !skip.has(id));
}

/** The artists that still need one of the sources, the most played first. */
async function getArtistsFor(source: "needsDeezer" | "needsListenBrainz") {
  const [all, waiting] = await Promise.all([
    getAllArtists(),
    ArtistGenresModel.distinct("artistId", { [source]: true }),
  ]);
  const wanted = new Set(waiting);
  return all.filter((id) => wanted.has(id));
}

async function loadArtists(artistIds: string[]): Promise<Findings[]> {
  const [artists, tracks, stored, similarities] = await Promise.all([
    ArtistModel.find(
      { id: { $in: artistIds }, name: HAS_NAME },
      { _id: 0, id: 1, name: 1 },
    ).lean(),
    TrackModel.find(
      { artists: { $in: artistIds }, name: HAS_NAME },
      { _id: 0, id: 1, name: 1, artists: 1 },
    ).lean(),
    ArtistGenresModel.find({ artistId: { $in: artistIds } }).lean(),
    ArtistSimilarityModel.find(
      { artistId: { $in: artistIds } },
      { _id: 0, artistId: 1, edges: 1 },
    ).lean(),
  ]);
  const plays = new Map(
    (
      await InfosModel.aggregate<{ _id: string; plays: number }>([
        { $match: { id: { $in: tracks.map((track) => track.id) } } },
        { $group: { _id: "$id", plays: { $sum: 1 } } },
      ])
    ).map((entry) => [entry._id, entry.plays]),
  );
  const tracksByArtist = new Map<string, typeof tracks>();
  for (const track of tracks) {
    for (const id of track.artists) {
      const own = tracksByArtist.get(id) ?? [];
      own.push(track);
      tracksByArtist.set(id, own);
    }
  }
  const nameById = new Map(artists.map((artist) => [artist.id, artist.name]));
  const storedById = new Map(stored.map((entry) => [entry.artistId, entry]));
  const edgesById = new Map(similarities.map((s) => [s.artistId, s.edges]));
  return artistIds.flatMap((artistId) => {
    const name = nameById.get(artistId);
    if (!name) {
      return [];
    }
    const score = (track: (typeof tracks)[number]) =>
      // Sources file a song under its main artist.
      (track.artists[0] === artistId ? 1_000_000 : 0) +
      (plays.get(track.id) ?? 0);
    const titles = (tracksByArtist.get(artistId) ?? [])
      .sort((a, b) => score(b) - score(a) || a.id.localeCompare(b.id))
      .map((track) => track.name);
    return [
      {
        artistId,
        name,
        titles: uniq(titles).slice(0, TITLES_PER_ARTIST),
        stored: storedById.get(artistId),
        storedEdges: edgesById.get(artistId) ?? [],
        mbids: [],
        tags: {},
        edges: [],
        needsListenBrainz: false,
      },
    ];
  });
}

/** Runs one step for the artists. When its source is down, others go on. */
async function step(
  name: string,
  artists: Findings[],
  run: () => Promise<void>,
): Promise<Outcome> {
  if (artists.length === 0) {
    return "answered";
  }
  try {
    await run();
    return "answered";
  } catch (e) {
    const isRefused = e instanceof RefusedError;
    // The client already told about a refusal, once for all requests.
    const log = isRefused ? logger.debug : logger.warn;
    log(`Genres: ${name} failed: ${e?.message ?? e}`);
    for (const artist of artists) {
      if (isRefused && name.startsWith("ListenBrainz")) {
        artist.needsListenBrainz = true;
      } else {
        artist.retryMs = Math.max(
          artist.retryMs ?? 0,
          isRefused ? RECHECK_REFUSED_MS : RECHECK_DOWN_MS,
        );
      }
    }
    return isRefused ? "refused" : "down";
  }
}

/** Finds the entries of the artists, one for each at most. */
async function askWikidata(
  api: Sources,
  key: WikidataKey,
  artists: Findings[],
  idOf: (artist: Findings) => string,
) {
  const entries = await api.getWikidataArtists(key, artists.map(idOf));
  const field = {
    spotifyId: "spotifyIds",
    deezerId: "deezerIds",
    mbid: "mbids",
  } as const;
  return artists.flatMap((artist) => {
    const entry = entries.find((e) => e[field[key]].includes(idOf(artist)));
    return entry ? [{ artist, entry }] : [];
  });
}

function applyWikidata(artist: Findings, entry: WikidataArtist) {
  artist.wikidataId = entry.wikidataId;
  artist.deezerId ??= entry.deezerIds[0];
  artist.tags.wikidata = entry.genres.map((name) => ({ name, count: 1 }));
  artist.country ??= toCountry(entry.countries[0]);
}

const byMbid = (artist: Findings) => artist.mbids[0]!;

/** What an earlier check found, for the time without ListenBrainz. */
const getStoredMatch = ({ stored }: Findings) =>
  stored?.mbid
    ? { mbid: stored.mbid, sure: stored.identity === "title" }
    : undefined;

/**
 * Finds the MusicBrainz IDs: by songs, and by the Spotify ID in Wikidata.
 * Several songs that agree are the best evidence, because links between the
 * databases sometimes lead to a namesake.
 */
async function identify(api: Sources, artists: Findings[]) {
  let bySongs: Awaited<ReturnType<typeof identifyBySongs>> = [];
  let bySpotifyId: Awaited<ReturnType<typeof askWikidata>> = [];
  const withSpotifyId = artists.filter(({ artistId }) => !isLocal(artistId));
  const [outcome] = await Promise.all([
    step("ListenBrainz songs", artists, async () => {
      bySongs = await identifyBySongs(artists, api.findListenBrainzRecordings);
    }),
    step("Wikidata", withSpotifyId, async () => {
      bySpotifyId = await askWikidata(
        api,
        "spotifyId",
        withSpotifyId,
        (artist) => artist.artistId,
      );
    }),
  ]);
  const entryOf = new Map(bySpotifyId.map((e) => [e.artist, e.entry]));
  for (const [index, artist] of artists.entries()) {
    const song =
      outcome === "answered" ? bySongs[index] : getStoredMatch(artist);
    const entry = entryOf.get(artist);
    const agrees =
      !song || !entry?.mbids.length || entry.mbids.includes(song.mbid);
    if (entry && (agrees || !song.sure)) {
      applyWikidata(artist, entry);
      artist.mbids = agrees && song ? [song.mbid] : entry.mbids;
      artist.identity = "spotify-id";
    } else if (song) {
      artist.mbids = [song.mbid];
      artist.identity = outcome === "answered" ? "title" : undefined;
    }
  }
  return outcome;
}

function applyListenBrainz(artist: Findings, entries: ListenBrainzArtist[]) {
  const own = entries.filter((entry) =>
    artist.mbids.includes(entry.artist_mbid),
  );
  // Wikidata links some artists to two entries, for example for a solo
  // project under the real name. The one with more tags is the known one.
  const votes = (entry: ListenBrainzArtist) =>
    (entry.tag?.artist ?? []).reduce((sum, tag) => sum + tag.count, 0);
  own.sort((a, b) => votes(b) - votes(a));
  const best = own[0];
  if (!best) {
    return;
  }
  artist.mbids = [best.artist_mbid];
  artist.tags.musicbrainz = (best.tag?.artist ?? []).map(({ tag, count }) => ({
    name: tag,
    count,
  }));
  artist.beginYear = best.begin_year;
  artist.deezerId ??= Object.values(best.rels ?? {})
    .map((url) => /deezer\.com\/(?:\w+\/)?artist\/(\d+)/.exec(url)?.[1])
    .find((id) => id !== undefined);
}

function addListenBrainzEdges(
  artist: Findings,
  similar: Awaited<ReturnType<Sources["getListenBrainzSimilarArtists"]>>,
) {
  // The API can give the same artist several times.
  const own = uniqBy(similar, (entry) => entry.artist_mbid);
  const maxScore = Math.max(1, ...own.map((entry) => entry.score));
  artist.edges.push(
    ...own.map((entry) => ({
      name: entry.name,
      mbid: entry.artist_mbid,
      // The root keeps the middle of the list, because the counts of a few
      // very popular artists are far above all others.
      score: 0.8 * Math.sqrt(entry.score / maxScore),
      source: "listenbrainz" as const,
    })),
  );
}

/** Tags, country and similar artists of all artists with a MusicBrainz ID. */
async function describe(api: Sources, all: Findings[]) {
  const artists = all.filter((artist) => artist.mbids.length > 0);
  const outcomes = [
    await step("ListenBrainz", artists, async () => {
      const entries = await api.getListenBrainzArtists(
        artists.flatMap((artist) => artist.mbids),
      );
      for (const artist of artists) {
        applyListenBrainz(artist, entries);
      }
    }),
  ];
  const withoutWikidata = artists.filter((artist) => !artist.wikidataId);
  outcomes.push(
    ...(await Promise.all([
      step("ListenBrainz countries", artists, async () => {
        const countries = await api.getListenBrainzCountries(
          artists.map(byMbid),
        );
        for (const artist of artists) {
          // Where the music is from, and not the passport as in Wikidata.
          artist.country =
            toCountry(countries.get(byMbid(artist))) ?? artist.country;
        }
      }),
      step("ListenBrainz similarity", artists, async () => {
        const similar = Map.groupBy(
          await api.getListenBrainzSimilarArtists(artists.map(byMbid)),
          (entry) => entry.reference_mbid,
        );
        for (const artist of artists) {
          addListenBrainzEdges(artist, similar.get(byMbid(artist)) ?? []);
        }
      }),
    ])),
  );
  // Not a reason to stop: ListenBrainz has more and better genres.
  await step("Wikidata", withoutWikidata, async () => {
    for (const { artist, entry } of await askWikidata(
      api,
      "mbid",
      withoutWikidata,
      byMbid,
    )) {
      applyWikidata(artist, entry);
    }
  });
  return worst(outcomes);
}

/** The new edges, and the old ones of sources that gave nothing new. */
const mergeEdges = ({ edges, storedEdges }: Findings) => {
  const renewed = new Set(edges.map((edge) => edge.source));
  return [...edges, ...storedEdges.filter((edge) => !renewed.has(edge.source))]
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_EDGES);
};

/** Whether the other sources say enough to guess the exact genres. */
function lacksData(artist: Findings) {
  const direct = directGenres({
    tags: { ...artist.stored?.tags, ...artist.tags },
    isEnglish: false,
  });
  return !isSpecific(direct) || mergeEdges(artist).length === 0;
}

/** Deezer had its turn, also if it did not find the artist. */
const wasInDeezer = ({ stored, storedEdges }: Findings) =>
  stored?.tags?.deezer !== undefined ||
  storedEdges.some((edge) => edge.source === "deezer") ||
  // Only the answer of ListenBrainz was still missing.
  (stored?.needsListenBrainz === true && !stored.needsDeezer);

/** When to ask the sources again, after all of them had their turn. */
function planNextCheck({ stored, retryMs, ...artist }: Findings, now: Date) {
  const { mbids, deezerId, wikidataId, needsListenBrainz } = artist;
  const isFound = Boolean(mbids[0] || deezerId || wikidataId);
  const oldMisses = stored?.misses ?? 0;
  // A source without an answer says nothing about the artist.
  const isComplete = retryMs === undefined && !needsListenBrainz;
  const misses = isFound ? 0 : isComplete ? oldMisses + 1 : oldMisses;
  const recheckMs =
    retryMs ??
    (isFound || needsListenBrainz
      ? RECHECK_FOUND_MS
      : Math.min(RECHECK_MISSED_MS * 2 ** (misses - 1), MAX_RECHECK_MISSED_MS));
  return { misses, nextCheckAt: new Date(now.getTime() + recheckMs) };
}

/** Deezer comes after the others, so their plan stays, except for a new find. */
function planAfterDeezer(artist: Findings, now: Date) {
  const { stored, deezerId, retryMs } = artist;
  const isNew = deezerId !== undefined && (stored?.misses ?? 0) > 0;
  return !stored || isNew || retryMs !== undefined
    ? planNextCheck(artist, now)
    : { misses: stored.misses, nextCheckAt: stored.nextCheckAt };
}

async function save(
  artist: Findings,
  now: Date,
  plan: Pick<ArtistGenres, "misses" | "nextCheckAt" | "needsDeezer">,
) {
  const { artistId, name, deezerId, wikidataId, beginYear, stored } = artist;
  const mbid = artist.mbids[0];
  const { retryMs, needsListenBrainz } = artist;
  // The stored one can be from ListenBrainz, which is better than Wikidata.
  const country =
    (retryMs !== undefined || needsListenBrainz
      ? stored?.country
      : undefined) ?? artist.country;
  // Only what was found: a source that is down must not remove older data.
  const facts = Object.fromEntries(
    Object.entries({
      mbid,
      deezerId,
      wikidataId,
      identity: artist.identity,
      country,
      beginYear,
      ...Object.fromEntries(
        Object.entries(artist.tags).map(([source, tags]) => [
          `tags.${source}`,
          tags as SourceTag[],
        ]),
      ),
    }).filter(([, value]) => value !== undefined),
  );
  await ArtistGenresModel.updateOne(
    { artistId },
    {
      $set: {
        name,
        ...facts,
        checkedAt: now,
        ...plan,
        needsListenBrainz,
        version: SOURCES_VERSION,
      },
    },
    { upsert: true },
  );
  if (artist.edges.length > 0) {
    await ArtistSimilarityModel.updateOne(
      { artistId },
      { $set: { edges: mergeEdges(artist) } },
      { upsert: true },
    );
  }
}

/**
 * Asks the sources that answer for many artists at once, and stores the
 * answers. The outcome is that of ListenBrainz, the main source.
 */
export async function checkArtists(
  artistIds: string[],
  api: Sources = sources,
  now = new Date(),
) {
  const artists = await loadArtists(artistIds);
  const identified = await identify(api, artists);
  const described = await describe(api, artists);
  await Promise.all(
    artists.map((artist) =>
      save(artist, now, {
        ...planNextCheck(artist, now),
        needsDeezer: lacksData(artist) && !wasInDeezer(artist),
      }),
    ),
  );
  if (artists.length < artistIds.length) {
    // Artists without a name in the catalogue get their turn later.
    logger.debug(
      `Genres: ${artistIds.length - artists.length} artists have no name yet`,
    );
  }
  return { checked: artists.length, outcome: worst([identified, described]) };
}

/** Finds the artist in Deezer by a song, so that namesakes do not match. */
async function findInDeezer(api: Sources, artist: Findings) {
  for (const title of artist.titles) {
    const tracks = await api.searchDeezerTracks(title, artist.name);
    const match = tracks.find(
      (track) =>
        isSameName(track.artist.name, artist.name) &&
        isSameTitle(track.title, title),
    );
    if (match) {
      return String(match.artist.id);
    }
  }
  return undefined;
}

async function addDeezerData(api: Sources, artist: Findings) {
  artist.deezerId =
    artist.stored?.deezerId ?? (await findInDeezer(api, artist));
  const id = artist.deezerId;
  if (!id) {
    return;
  }
  artist.identity = artist.stored?.identity ?? "deezer-title";
  const related = await api.getDeezerRelatedArtists(id);
  artist.edges.push(
    ...related
      .slice(0, DEEZER_RELATED_COUNT)
      .map((entry, index) => ({
        name: entry.name,
        deezerId: String(entry.id),
        score: 0.9 * (1 - index / (DEEZER_RELATED_COUNT * 1.5)),
        source: "deezer" as const,
      })),
  );
  artist.tags.deezer = await api.getDeezerAlbumGenres(id);
}

/**
 * Asks Deezer about artists for which the others had too little. It needs
 * several requests for each artist.
 */
export async function checkInDeezer(
  artistIds: string[],
  api: Sources = sources,
  now = new Date(),
) {
  const artists = await loadArtists(artistIds);
  const done: Findings[] = [];
  let failures = 0;
  let outcome: Outcome = "answered";
  for (const artist of artists) {
    // This does not ask ListenBrainz about all of them.
    artist.needsListenBrainz = artist.stored?.needsListenBrainz ?? false;
    const answer = await step("Deezer", [artist], () =>
      addDeezerData(api, artist),
    );
    if (answer === "answered") {
      failures = 0;
      done.push(artist);
      continue;
    }
    failures += 1;
    if (answer === "refused" || failures >= MAX_DEEZER_FAILURES) {
      outcome = answer;
      break;
    }
  }
  // The ID in Deezer can lead to the entries in the other databases.
  const isNew = done.filter(
    ({ deezerId, stored }) => deezerId && !stored?.mbid && !stored?.wikidataId,
  );
  await step("Wikidata", isNew, async () => {
    for (const { artist, entry } of await askWikidata(
      api,
      "deezerId",
      isNew,
      (a) => a.deezerId!,
    )) {
      applyWikidata(artist, entry);
      artist.mbids = entry.mbids;
    }
  });
  await describe(api, isNew);
  await Promise.all(
    done.map((artist) =>
      save(artist, now, {
        ...planAfterDeezer(artist, now),
        needsDeezer: false,
      }),
    ),
  );
  return { checked: done.length, outcome };
}

/**
 * Checks artists until all are done or the time is over. Each batch is
 * stored, so the next run goes on after a restart. `onBatch` runs after each
 * one.
 *
 * When a source is down, a short pause mostly helps. When ListenBrainz refuses
 * to answer or stays down, the run goes on without it, and a later run asks it
 * about these artists.
 */
export async function enrichArtists({
  maxMs,
  api = sources,
  outagePauseMs = OUTAGE_PAUSE_MS,
  onBatch,
}: {
  maxMs: number;
  api?: Sources;
  outagePauseMs?: number;
  onBatch?: () => Promise<void> | void;
}) {
  const end = Date.now() + maxMs;
  let current = api;
  let checked = 0;
  let pauses = 0;
  /** Returns false when it is better not to wait any more. */
  const pause = async () => {
    pauses += 1;
    if (pauses > MAX_PAUSES || Date.now() + outagePauseMs >= end) {
      return false;
    }
    await wait(outagePauseMs);
    return true;
  };
  const leaveOutListenBrainz = () => {
    current = withoutListenBrainz(api);
  };

  /** Repeats a batch after a pause, because it has the most played artists. */
  const checkMany = async (ids: string[], needsListenBrainz: boolean) => {
    const batches = chunk(ids, BATCH_SIZE);
    while (batches.length > 0 && Date.now() < end) {
      const result = await checkArtists(batches[0]!, current);
      await onBatch?.();
      if (result.outcome === "down") {
        if (!(await pause())) {
          leaveOutListenBrainz();
        }
        continue;
      }
      if (result.outcome === "refused") {
        leaveOutListenBrainz();
        if (needsListenBrainz) {
          return;
        }
      }
      checked += result.checked;
      batches.shift();
    }
  };
  await checkMany(await getArtistsToCheck(), false);
  if (current === api) {
    await checkMany(await getArtistsFor("needsListenBrainz"), true);
  }

  // An artist that fails keeps its turn for the next run.
  const asked = new Set<string>();
  while (Date.now() < end) {
    const [next] = chunk(
      (await getArtistsFor("needsDeezer")).filter((id) => !asked.has(id)),
      DEEZER_BATCH_SIZE,
    );
    if (!next) {
      break;
    }
    const result = await checkInDeezer(next, current);
    await onBatch?.();
    checked += result.checked;
    if (result.outcome === "answered") {
      next.forEach((id) => asked.add(id));
    } else if (result.outcome === "refused" || !(await pause())) {
      break;
    }
  }
  const [left, leftForDeezer, leftForListenBrainz] = await Promise.all([
    getArtistsToCheck(),
    ArtistGenresModel.countDocuments({ needsDeezer: true }),
    ArtistGenresModel.countDocuments({ needsListenBrainz: true }),
  ]);
  return { checked, left: left.length, leftForDeezer, leftForListenBrainz };
}
