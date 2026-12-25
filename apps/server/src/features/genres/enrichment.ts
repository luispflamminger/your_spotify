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
  getListenBrainzArtists,
  getListenBrainzSimilarArtists,
  ListenBrainzArtist,
} from "../../tools/apis/listenBrainzApi";
import {
  getMusicBrainzArtistsByUrl,
  searchMusicBrainzRecordings,
} from "../../tools/apis/musicBrainzApi";
import {
  getWikidataArtists,
  WikidataArtist,
  WikidataKey,
} from "../../tools/apis/wikidataApi";
import { logger } from "../../tools/logger";
import { chunk, uniq, uniqBy } from "../../tools/misc";
import { isSameName, isSameTitle } from "./matching";
import { updateGenres } from "./update";

/** The requests that the enrichment makes. Tests replace them. */
export const sources = {
  getDeezerAlbumGenres,
  getDeezerRelatedArtists,
  searchDeezerTracks,
  getListenBrainzArtists,
  getListenBrainzSimilarArtists,
  getMusicBrainzArtistsByUrl,
  searchMusicBrainzRecordings,
  getWikidataArtists,
};
export type Sources = typeof sources;

const BATCH_SIZE = 25;
const DAY_MS = 24 * 60 * 60 * 1000;
const RECHECK_FOUND_MS = 120 * DAY_MS;
const RECHECK_MISSED_MS = 7 * DAY_MS;
const MAX_RECHECK_MISSED_MS = 90 * DAY_MS;
const TITLES_PER_ARTIST = 3;
const MAX_EDGES = 60;
// Deezer gives similar artists in order, but without a score.
const DEEZER_RELATED_COUNT = 25;
// Deezer has only wide genres: skip it when other sources have enough.
const ENOUGH_TAGS = 4;

const deezerUrl = (id: string) => `https://www.deezer.com/artist/${id}`;
const spotifyUrl = (id: string) => `https://open.spotify.com/artist/${id}`;
const isLocal = (artistId: string) => artistId.startsWith("local-");

// English country names, as MusicBrainz writes them, to their codes.
const countryCodes = new Map<string, string>();
const countryNames = new Intl.DisplayNames(["en"], { type: "region" });
const LETTERS = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"];
for (const code of LETTERS.flatMap((a) => LETTERS.map((b) => a + b))) {
  const name = countryNames.of(code);
  if (name && name !== code && !countryCodes.has(name)) {
    countryCodes.set(name, code);
  }
}

interface Candidate {
  artistId: string;
  name: string;
  /** The most played titles first. */
  titles: string[];
}

interface Findings extends Candidate {
  mbids: string[];
  deezerId?: string;
  wikidataId?: string;
  identity?: ArtistGenres["identity"];
  country?: string;
  beginYear?: number;
  tags: ArtistGenres["tags"];
  edges: SimilarityEdge[];
  /** A source did not answer, so the result is not complete. */
  incomplete: boolean;
}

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

/**
 * The artists to check now: unknown ones and those whose data is old. The
 * most played artists come first, then artists of the library and guests.
 */
export async function getArtistsToCheck(now = new Date()) {
  const [played, guests, likedIds, playlists, done, unnamed] =
    await Promise.all([
      getPlayedArtists(),
      InfosModel.distinct("artistIds"),
      LibraryItemModel.distinct("id", { kind: "track", removedAt: null }),
      LibraryPlaylistModel.distinct("items.id", { removedAt: null }),
      ArtistGenresModel.distinct("artistId", { nextCheckAt: { $gt: now } }),
      // Nobody can look them up. They get their turn when they have a name.
      ArtistModel.distinct("id", { name: UNKNOWN_NAME }),
    ]);
  const libraryArtists = await TrackModel.distinct("artists", {
    id: { $in: [...likedIds, ...playlists] },
  });
  const skip = new Set([...done, ...unnamed]);
  return uniq([...played, ...libraryArtists, ...guests]).filter(
    (id) => id && !skip.has(id),
  );
}

async function loadCandidates(artistIds: string[]): Promise<Candidate[]> {
  const [artists, tracks] = await Promise.all([
    ArtistModel.find(
      { id: { $in: artistIds }, name: HAS_NAME },
      { _id: 0, id: 1, name: 1 },
    ).lean(),
    TrackModel.find(
      { artists: { $in: artistIds }, name: HAS_NAME },
      { _id: 0, id: 1, name: 1, artists: 1 },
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
  const nameById = new Map(artists.map((artist) => [artist.id, artist.name]));
  return artistIds.flatMap((artistId) => {
    const name = nameById.get(artistId);
    if (!name) {
      return [];
    }
    const score = (track: (typeof tracks)[number]) =>
      // Sources file a song under its main artist.
      (track.artists[0] === artistId ? 1_000_000 : 0) +
      (plays.get(track.id) ?? 0);
    const titles = tracks
      .filter((track) => track.artists.includes(artistId))
      .sort((a, b) => score(b) - score(a) || a.id.localeCompare(b.id))
      .map((track) => track.name);
    return [
      { artistId, name, titles: uniq(titles).slice(0, TITLES_PER_ARTIST) },
    ];
  });
}

/** Runs one step for the artists. When its source is down, others go on. */
async function step(
  name: string,
  artists: Findings[],
  run: () => Promise<void>,
) {
  if (artists.length === 0) {
    return;
  }
  try {
    await run();
  } catch (e) {
    logger.warn(`Genres: ${name} failed: ${e?.message ?? e}`);
    for (const artist of artists) {
      artist.incomplete = true;
    }
  }
}

function applyWikidata(artist: Findings, entry: WikidataArtist) {
  artist.wikidataId = entry.wikidataId;
  artist.deezerId ??= entry.deezerIds[0];
  artist.mbids = uniq([...artist.mbids, ...entry.mbids]);
  artist.tags.wikidata = entry.genres.map((name) => ({ name, count: 1 }));
  // "DD" was East Germany.
  const countries = uniq(
    entry.countries.map((code) => (code === "DD" ? "DE" : code)),
  );
  // Somebody who sings in German belongs to the German scene, wherever the
  // passport is from.
  artist.country ??= entry.languages[0] === "de" ? "DE" : countries[0];
}

async function findInWikidata(
  api: Sources,
  key: WikidataKey,
  artists: Findings[],
  idsOf: (artist: Findings) => string[],
) {
  const entries = await api.getWikidataArtists(key, artists.flatMap(idsOf));
  const field = {
    spotifyId: "spotifyIds",
    deezerId: "deezerIds",
    mbid: "mbids",
  } as const;
  for (const artist of artists) {
    const ids = idsOf(artist);
    const entry = entries.find((candidate) =>
      candidate[field[key]].some((id) => ids.includes(id)),
    );
    if (entry) {
      applyWikidata(artist, entry);
    }
  }
}

async function findInMusicBrainz(
  api: Sources,
  artists: Findings[],
  urlOf: (artist: Findings) => string,
) {
  const found = await api.getMusicBrainzArtistsByUrl(artists.map(urlOf));
  for (const artist of artists) {
    const match = found.get(urlOf(artist));
    if (match) {
      artist.mbids = uniq([match.id, ...artist.mbids]);
      artist.country = match.country ?? artist.country;
    }
  }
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

/** The same in MusicBrainz, for artists that Deezer does not link to. */
async function findInMusicBrainzByTitle(api: Sources, artist: Findings) {
  const title = artist.titles[0];
  if (!title) {
    return;
  }
  const recordings = await api.searchMusicBrainzRecordings(title, artist.name);
  const match = recordings
    .filter((recording) => isSameTitle(recording.title, title))
    .flatMap((recording) => recording["artist-credit"])
    .find((credit) => isSameName(credit.artist.name, artist.name));
  if (match) {
    artist.mbids = [match.artist.id];
    artist.country = match.artist.country ?? artist.country;
    artist.identity ??= "title";
  }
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
  artist.country ??= best.area ? countryCodes.get(best.area) : undefined;
  artist.deezerId ??= Object.values(best.rels ?? {})
    .map((url) => /deezer\.com\/(?:\w+\/)?artist\/(\d+)/.exec(url)?.[1])
    .find((id) => id !== undefined);
}

async function addListenBrainzEdges(api: Sources, artists: Findings[]) {
  const similar = await api.getListenBrainzSimilarArtists(
    artists.map((artist) => artist.mbids[0]!),
  );
  for (const artist of artists) {
    // The API can give the same artist several times.
    const own = uniqBy(
      similar.filter((entry) => entry.reference_mbid === artist.mbids[0]),
      (entry) => entry.artist_mbid,
    );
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
}

const tagCount = (artist: Findings) =>
  (artist.tags.musicbrainz?.length ?? 0) + (artist.tags.wikidata?.length ?? 0);

async function addDeezerData(api: Sources, artist: Findings) {
  const id = artist.deezerId!;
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
  if (tagCount(artist) < ENOUGH_TAGS) {
    artist.tags.deezer = await api.getDeezerAlbumGenres(id);
  }
}

async function save(artist: Findings, now: Date) {
  const { artistId, name, deezerId, wikidataId, country, beginYear } = artist;
  const mbid = artist.mbids[0];
  const found = Boolean(mbid || deezerId || wikidataId);
  const previous = await ArtistGenresModel.findOne(
    { artistId },
    { misses: 1 },
  ).lean();
  const misses = found ? 0 : (previous?.misses ?? 0) + 1;
  const wait = artist.incomplete
    ? DAY_MS
    : found
      ? RECHECK_FOUND_MS
      : Math.min(RECHECK_MISSED_MS * 2 ** (misses - 1), MAX_RECHECK_MISSED_MS);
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
        nextCheckAt: new Date(now.getTime() + wait),
        misses,
      },
    },
    { upsert: true },
  );
  if (artist.edges.length > 0) {
    const edges = artist.edges
      .sort((a, b) => b.score - a.score)
      .slice(0, MAX_EDGES);
    await ArtistSimilarityModel.updateOne(
      { artistId },
      { $set: { edges } },
      { upsert: true },
    );
  }
}

/** Asks all sources about a few artists and stores the answers. */
export async function checkArtists(
  artistIds: string[],
  api: Sources = sources,
  now = new Date(),
) {
  const candidates = await loadCandidates(artistIds);
  const artists = candidates.map(
    (candidate): Findings => ({
      ...candidate,
      mbids: [],
      tags: {},
      edges: [],
      incomplete: false,
    }),
  );

  const spotifyArtists = artists.filter((artist) => !isLocal(artist.artistId));
  await step("Wikidata", spotifyArtists, () =>
    findInWikidata(api, "spotifyId", spotifyArtists, (a) => [a.artistId]),
  );
  await step("MusicBrainz", spotifyArtists, () =>
    findInMusicBrainz(api, spotifyArtists, (a) => spotifyUrl(a.artistId)),
  );
  for (const artist of artists) {
    if (artist.mbids.length > 0 || artist.wikidataId) {
      artist.identity = "spotify-id";
    }
  }

  // One by one, because Deezer has no lookup for many artists. The links of
  // the databases above sometimes lead to a namesake, so a song decides.
  for (const artist of artists) {
    await step("Deezer search", [artist], async () => {
      const deezerId = await findInDeezer(api, artist);
      if (deezerId) {
        artist.deezerId = deezerId;
        artist.identity ??= "deezer-title";
      }
    });
  }

  const viaDeezer = artists.filter((a) => a.deezerId && a.mbids.length === 0);
  await step("MusicBrainz", viaDeezer, () =>
    findInMusicBrainz(api, viaDeezer, (a) => deezerUrl(a.deezerId!)),
  );
  const wikidataViaDeezer = artists.filter((a) => a.deezerId && !a.wikidataId);
  await step("Wikidata", wikidataViaDeezer, () =>
    findInWikidata(api, "deezerId", wikidataViaDeezer, (a) => [a.deezerId!]),
  );
  for (const artist of artists.filter((entry) => entry.mbids.length === 0)) {
    await step("MusicBrainz search", [artist], () =>
      findInMusicBrainzByTitle(api, artist),
    );
  }

  const withMbid = artists.filter((artist) => artist.mbids.length > 0);
  await step("ListenBrainz", withMbid, async () => {
    const entries = await api.getListenBrainzArtists(
      withMbid.flatMap((artist) => artist.mbids),
    );
    for (const artist of withMbid) {
      applyListenBrainz(artist, entries);
    }
  });
  await step("ListenBrainz similarity", withMbid, () =>
    addListenBrainzEdges(api, withMbid),
  );
  for (const artist of artists.filter((entry) => entry.deezerId)) {
    await step("Deezer", [artist], () => addDeezerData(api, artist));
  }

  await Promise.all(artists.map((artist) => save(artist, now)));
  return artists.length;
}

const handlers = new Set<() => void>();

/** Calls `handler` each time after new artists got their genres. */
export const onGenresUpdated = (handler: () => void) => {
  handlers.add(handler);
};

/**
 * Checks artists until all are done or the time is over, and updates the
 * genres now and then. Each batch is stored, so the next run goes on after a
 * restart.
 */
export async function collectGenres({
  maxMs,
  api = sources,
}: {
  maxMs: number;
  api?: Sources;
}) {
  const end = Date.now() + maxMs;
  let checked = 0;
  // The first genres come after a minute or two. The later updates are rarer,
  // because each one computes all artists again.
  for (let round = BATCH_SIZE; ; round *= 2) {
    // Read it again each time: a new user can have joined.
    const queue = await getArtistsToCheck();
    let done = 0;
    for (const batch of chunk(queue.slice(0, round), BATCH_SIZE)) {
      if (Date.now() >= end) {
        break;
      }
      done += await checkArtists(batch, api);
    }
    checked += done;
    const { artists, withGenres } = await updateGenres();
    if (done > 0) {
      handlers.forEach((handler) => handler());
    }
    const left = queue.length - done;
    if (left === 0 || done === 0 || Date.now() >= end) {
      return { checked, left, artists, withGenres };
    }
  }
}
