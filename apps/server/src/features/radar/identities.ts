import {
  ArtistGenresModel,
  RadarArtistModel,
  RadarIdentityModel,
  TrackModel,
} from "../../database/Models";
import { RadarArtist, RadarIdentity } from "../../database/schemas/radar";
import { HAS_NAME } from "../../spotify/unknownNames";
import {
  DeezerArtistDetails,
  searchDeezerArtists,
  searchDeezerTracks,
} from "../../tools/apis/deezerApi";
import { getMusicBrainzArtistsByUrl } from "../../tools/apis/musicBrainzApi";
import { logger } from "../../tools/logger";
import { chunk, uniqBy } from "../../tools/misc";
import { isWatched } from "./artists";
import { nameKey } from "./names";
import { releaseKey } from "./releaseTitles";

/** The requests that this file makes. Tests replace them. */
export const identityApi = {
  getMusicBrainzArtistsByUrl,
  searchDeezerArtists,
  searchDeezerTracks,
};

const DAY_MS = 24 * 60 * 60 * 1000;
const RECHECK_FOUND_MS = 120 * DAY_MS;
const RECHECK_MISSED_MS = 14 * DAY_MS;
const RETRY_FAILED_MS = DAY_MS;
/** After so many failures in a row, Deezer itself has a problem. */
const MAX_CONSECUTIVE_FAILURES = 5;
const URLS_PER_REQUEST = 50;
const TITLES_TO_TRY = 3;
/** Another artist with fewer fans than this share is not worth a doubt. */
const RELEVANT_NAMESAKE_SHARE = 0.3;
const MIN_NAMESAKE_FANS = 500;

const spotifyUrl = (id: string) => `https://open.spotify.com/artist/${id}`;
const deezerUrl = (id: string) => `https://www.deezer.com/artist/${id}`;

/** The watched artists of all users, the most important ones first. */
export async function getAllWatchedArtists() {
  const artists = await RadarArtistModel.find({
    choice: { $ne: "muted" },
  }).lean<RadarArtist[]>();
  const importance = (artist: RadarArtist) =>
    artist.choice === "pinned" ? Infinity : artist.score;
  return uniqBy(
    artists
      .filter(isWatched)
      .sort((a, b) => (importance(b) > importance(a) ? 1 : -1)),
    ({ artistId }) => artistId,
  );
}

const save = (artistId: string, name: string, found: Partial<RadarIdentity>) =>
  RadarIdentityModel.updateOne(
    { artistId },
    { $set: { ...found, name } },
    { upsert: true },
  );

/**
 * Finds the MusicBrainz IDs that belong to the Spotify IDs. Many artists fit
 * into one request, so this is done for all of them at once.
 */
async function findMbids(artists: RadarArtist[]) {
  const known = await RadarIdentityModel.find({
    mbid: { $exists: true },
  }).distinct("artistId");
  const skip = new Set(known);
  const open = artists.filter(
    ({ artistId }) => !artistId.startsWith("local-") && !skip.has(artistId),
  );
  for (const part of chunk(open, URLS_PER_REQUEST)) {
    const found = await identityApi.getMusicBrainzArtistsByUrl(
      part.map(({ artistId }) => spotifyUrl(artistId)),
    );
    for (const { artistId, name } of part) {
      const mbid = found.get(spotifyUrl(artistId))?.id;
      if (mbid) {
        await save(artistId, name, { mbid });
      }
    }
  }
}

/** Titles by the artist, to recognise the right one of several namesakes. */
async function getTitles(artistIds: string[]) {
  const tracks = await TrackModel.aggregate<{ name: string }>([
    { $match: { artists: { $in: artistIds }, name: HAS_NAME } },
    { $match: { $expr: { $in: [{ $first: "$artists" }, artistIds] } } },
    {
      $lookup: {
        from: "infos",
        localField: "id",
        foreignField: "id",
        pipeline: [{ $limit: 50 }, { $project: { _id: 1 } }],
        as: "plays",
      },
    },
    { $project: { name: 1, plays: { $size: "$plays" } } },
    { $sort: { plays: -1, _id: 1 } },
    { $limit: 20 },
  ]);
  return uniqBy(tracks, ({ name }) => releaseKey(name))
    .slice(0, TITLES_TO_TRY)
    .map(({ name }) => name);
}

/** Finds the artist on Deezer who made songs that the user has. */
async function findByTitles({ name, key, artistIds }: RadarArtist) {
  for (const title of await getTitles(artistIds)) {
    const tracks = await identityApi.searchDeezerTracks(title, name);
    const match = tracks.find(
      (track) =>
        nameKey(track.artist.name) === key &&
        releaseKey(track.title) === releaseKey(title),
    );
    if (match) {
      return String(match.artist.id);
    }
  }
  return undefined;
}

function countNamesakes(
  artist: DeezerArtistDetails,
  all: DeezerArtistDetails[],
) {
  const limit = Math.max(
    MIN_NAMESAKE_FANS,
    artist.nb_fan * RELEVANT_NAMESAKE_SHARE,
  );
  return all.filter(({ id, nb_fan }) => id !== artist.id && nb_fan >= limit)
    .length;
}

async function identify(artist: RadarArtist, now: Date) {
  const { artistId, artistIds, name, key } = artist;
  // The genre collector finds the same IDs, by the Spotify ID if possible.
  const collected = await ArtistGenresModel.find(
    { artistId: { $in: artistIds } },
    { _id: 0, mbid: 1, deezerId: 1 },
  ).lean();
  const mbid = collected.find((entry) => entry.mbid)?.mbid;
  const deezerId =
    collected.find((entry) => entry.deezerId)?.deezerId ??
    (await findByTitles(artist));
  const sameName = (await identityApi.searchDeezerArtists(name)).filter(
    (entry) => nameKey(entry.name) === key,
  );
  const details = sameName.find(({ id }) => String(id) === deezerId);
  // The name of an artist in the search can differ from the one we know.
  const biggest = sameName.toSorted((a, b) => b.nb_fan - a.nb_fan)[0];
  await save(artistId, name, {
    ...(mbid ? { mbid } : {}),
    ...(deezerId ? { deezerId } : {}),
    ...(details?.picture_medium ? { image: details.picture_medium } : {}),
    namesakes: details
      ? countNamesakes(details, sameName)
      : biggest && deezerId === undefined
        ? countNamesakes(biggest, sameName)
        : 0,
    checkedAt: now,
  });
}

/** Local artists have no Spotify ID, but Deezer pages are linked as well. */
async function findMbidsByDeezer(artists: RadarArtist[]) {
  const open = await RadarIdentityModel.find({
    artistId: { $in: artists.map(({ artistId }) => artistId) },
    deezerId: { $exists: true },
    mbid: { $exists: false },
  }).lean();
  for (const part of chunk(open, URLS_PER_REQUEST)) {
    const found = await identityApi.getMusicBrainzArtistsByUrl(
      part.map(({ deezerId }) => deezerUrl(deezerId!)),
    );
    for (const { artistId, name, deezerId } of part) {
      const mbid = found.get(deezerUrl(deezerId!))?.id;
      if (mbid) {
        await save(artistId, name, { mbid });
      }
    }
  }
}

/**
 * Looks up the IDs of watched artists, at most `maxArtists` and until `maxMs`
 * is over. The next call goes on with the rest. Returns how many are done and
 * how many are left.
 */
export async function identifyArtists({
  now = new Date(),
  maxMs,
  maxArtists = Infinity,
}: {
  now?: Date;
  maxMs: number;
  maxArtists?: number;
}) {
  const end = Date.now() + maxMs;
  const watched = await getAllWatchedArtists();
  const identities = new Map(
    (await RadarIdentityModel.find().lean()).map((entry) => [
      entry.artistId,
      entry,
    ]),
  );
  const due = watched.filter(({ artistId }) => {
    const { checkedAt, retryAt, deezerId } = identities.get(artistId) ?? {};
    if (retryAt && retryAt > now) {
      return false;
    }
    const wait = deezerId ? RECHECK_FOUND_MS : RECHECK_MISSED_MS;
    return !checkedAt || now.getTime() - checkedAt.getTime() >= wait;
  });
  const open = due.slice(0, maxArtists);
  if (open.length === 0) {
    return { identified: 0, left: 0 };
  }
  const tryMusicBrainz = (find: () => Promise<void>) =>
    find().catch((e) =>
      logger.warn("Radar: MusicBrainz did not give artist IDs", e),
    );
  await tryMusicBrainz(() => findMbids(open));
  const done: RadarArtist[] = [];
  let failed = 0;
  let failuresInARow = 0;
  for (const artist of open) {
    if (Date.now() >= end || failuresInARow >= MAX_CONSECUTIVE_FAILURES) {
      break;
    }
    try {
      await identify(artist, now);
      done.push(artist);
      failuresInARow = 0;
    } catch (e) {
      logger.warn(`Radar: could not look up ${artist.name}`, e);
      await save(artist.artistId, artist.name, {
        retryAt: new Date(now.getTime() + RETRY_FAILED_MS),
      });
      failed += 1;
      failuresInARow += 1;
    }
  }
  await tryMusicBrainz(() => findMbidsByDeezer(done));
  return { identified: done.length, left: due.length - done.length - failed };
}
