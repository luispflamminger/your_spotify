import {
  RadarIdentityModel,
  RadarReleaseModel,
  UserModel,
} from "../../database/Models";
import {
  RadarRelease,
  ReleaseArtist,
  ReleaseType,
} from "../../database/schemas/radar";
import {
  DeezerAlbumDetails,
  getDeezerAlbum,
  getDeezerAlbums,
} from "../../tools/apis/deezerApi";
import { HttpError } from "../../tools/apis/queueHttpClient";
import { SpotifyAPI } from "../../tools/apis/spotifyApi";
import { logger } from "../../tools/logger";
import { getAllWatchedArtists } from "./identities";
import { nameKey } from "./names";
import { releaseKey } from "./releaseTitles";
import { addDays, toDay } from "./time";

/** The requests to Deezer. Tests replace them. */
export const releaseApi = { getDeezerAlbum, getDeezerAlbums };

const DAY_MS = 24 * 60 * 60 * 1000;
/** Releases older than this are not collected. */
export const COLLECT_DAYS = 180;
const KEEP_DAYS = 400;
/** A bit less than a day, so that the time of the check does not move. */
const CHECK_INTERVAL_MS = 23 * 60 * 60 * 1000;
const MAX_CONSECUTIVE_FAILURES = 5;

const TYPES: Record<string, ReleaseType> = {
  album: "album",
  ep: "ep",
  single: "single",
  compile: "compilation",
};
// Deezer's ID of "Various Artists". Everybody is a guest on a compilation.
const VARIOUS_ARTISTS = "5080";
const FULL_DAY = /^\d{4}-\d{2}-\d{2}$/;

function toRelease(
  album: DeezerAlbumDetails,
  now: Date,
): Omit<RadarRelease, "_id" | "spotifyChecks"> {
  const toArtist = ({ id, name }: { id: number; name: string }) => ({
    deezerId: String(id),
    name,
  });
  // Deezer lists everybody who is on the release as a contributor, also the
  // artists of a release by two. The title says who is only a guest.
  const main = toArtist(album.artist);
  const others = (album.contributors ?? [])
    .map(toArtist)
    .filter(({ deezerId }) => deezerId !== main.deezerId);
  const guestNames = nameKey(
    album.title.match(/\b(?:feat|ft|featuring|with)\b(.*)$/i)?.[1] ?? "-",
  );
  const isGuest = ({ name }: ReleaseArtist) =>
    guestNames.includes(nameKey(name));
  return {
    deezerId: String(album.id),
    title: album.title,
    type: TYPES[album.record_type] ?? "album",
    releaseDate: album.release_date,
    cover: album.cover_big ?? album.cover_medium,
    url: album.link,
    explicit: album.explicit_lyrics ?? false,
    tracks: album.nb_tracks,
    artists: [main, ...others.filter((artist) => !isGuest(artist))],
    guests: others.filter(isGuest),
    firstSeenAt: now,
  };
}

/** Stores the new releases of one artist. Returns how many there are. */
async function checkArtist(deezerId: string, now: Date) {
  const since = addDays(toDay(now), -COLLECT_DAYS);
  const albums = (await releaseApi.getDeezerAlbums(deezerId)).filter(
    ({ release_date }) => FULL_DAY.test(release_date) && release_date >= since,
  );
  const stored = await RadarReleaseModel.find({
    releaseDate: { $gte: since },
    "artists.0.deezerId": deezerId,
  }).lean<RadarRelease[]>();
  const known = new Map(
    (
      await RadarReleaseModel.find({
        deezerId: { $in: albums.map(({ id }) => String(id)) },
      }).lean<RadarRelease[]>()
    ).map((release) => [release.deezerId, release]),
  );
  let added = 0;
  for (const album of albums) {
    const old = known.get(String(album.id));
    if (old) {
      // Announced releases are often moved or renamed.
      if (old.releaseDate !== album.release_date || old.title !== album.title) {
        await RadarReleaseModel.updateOne(
          { deezerId: old.deezerId },
          { $set: { releaseDate: album.release_date, title: album.title } },
        );
      }
      continue;
    }
    // Only the details tell who is a guest.
    const details = await releaseApi.getDeezerAlbum(String(album.id));
    if (!details || String(details.artist.id) === VARIOUS_ARTISTS) {
      continue;
    }
    const { deezerId: id, ...release } = toRelease(details, now);
    await RadarReleaseModel.updateOne(
      { deezerId: id },
      { $setOnInsert: release },
      { upsert: true },
    );
    added += 1;
  }
  // Labels replace an album by a new one with another ID.
  const current = new Set(albums.map(({ id }) => String(id)));
  if (current.size > 0) {
    await RadarReleaseModel.deleteMany({
      _id: {
        $in: stored
          .filter((release) => !current.has(release.deezerId))
          .map(({ _id }) => _id),
      },
    });
  }
  return added;
}

/**
 * Asks Deezer for the releases of the artists that were not checked today,
 * the most important ones first, until `maxMs` is over. The next call goes on
 * with the rest.
 */
export async function checkReleases({
  now = new Date(),
  maxMs,
}: {
  now?: Date;
  maxMs: number;
}) {
  const end = Date.now() + maxMs;
  const watched = await getAllWatchedArtists();
  const identities = new Map(
    (await RadarIdentityModel.find({ deezerId: { $exists: true } }).lean()).map(
      (entry) => [entry.artistId, entry],
    ),
  );
  const due = watched.flatMap(({ artistId }) => {
    const identity = identities.get(artistId);
    const last = identity?.releasesCheckedAt?.getTime() ?? 0;
    return identity && now.getTime() - last >= CHECK_INTERVAL_MS
      ? [identity]
      : [];
  });
  let checked = 0;
  let added = 0;
  let failures = 0;
  for (const { artistId, deezerId, name } of due) {
    if (Date.now() >= end) {
      break;
    }
    try {
      added += await checkArtist(deezerId!, now);
      await RadarIdentityModel.updateOne(
        { artistId },
        { $set: { releasesCheckedAt: now } },
      );
      failures = 0;
    } catch (e) {
      logger.warn(`Radar: could not check the releases of ${name}`, e);
      failures += 1;
      if (failures >= MAX_CONSECUTIVE_FAILURES) {
        throw new Error("Deezer does not answer, trying again later", {
          cause: e,
        });
      }
    }
    checked += 1;
  }
  return { checked, added, left: due.length - checked };
}

export const removeOldReleases = (now = new Date()) =>
  RadarReleaseModel.deleteMany({
    releaseDate: { $lt: addDays(toDay(now), -KEEP_DAYS) },
  });

const MAX_SPOTIFY_SEARCHES = 15;
const MAX_SPOTIFY_CHECKS = 4;
const SPOTIFY_RETRY_MS = 2 * DAY_MS;

/**
 * Finds the release at Spotify by its exact title and artist. With the ID of
 * the artist, it can tell that somebody else with the same name made it.
 */
async function findAtSpotify(
  api: SpotifyAPI,
  release: Pick<RadarRelease, "title" | "artists">,
  artistIds: string[],
) {
  const artist = release.artists[0]!.name;
  const albums = await api.searchAlbums(release.title, artist, {
    waitForQuota: false,
  });
  const sameNames = albums.filter(
    (album) =>
      releaseKey(album.name) === releaseKey(release.title) &&
      album.artists.some(({ name }) => nameKey(name) === nameKey(artist)),
  );
  const matches = sameNames.filter(
    (album) =>
      artistIds.length === 0 ||
      album.artists.some(({ id }) => artistIds.includes(id)),
  );
  return {
    // "X" must not become "X (Deluxe)" when both exist.
    album:
      matches.find((album) => nameKey(album.name) === nameKey(release.title)) ??
      matches[0],
    isByNamesake: sameNames.length > 0 && matches.length === 0,
  };
}

/**
 * Replaces the search links of new releases by real ones. Uses only a few
 * searches at a time and stops when Spotify asks to slow down.
 */
export async function linkToSpotify(now = new Date()) {
  const user = await UserModel.findOne(
    { refreshToken: { $nin: [null, ""] } },
    { _id: 1 },
  ).lean();
  if (!user) {
    return 0;
  }
  const releases = await RadarReleaseModel.find({
    spotify: { $exists: false },
    // Spotify's search does not find announced releases.
    releaseDate: { $lte: toDay(now) },
    spotifyChecks: { $lt: MAX_SPOTIFY_CHECKS },
    $or: [
      { spotifyCheckedAt: { $exists: false } },
      { spotifyCheckedAt: { $lt: new Date(now.getTime() - SPOTIFY_RETRY_MS) } },
    ],
  })
    .sort({ releaseDate: -1 })
    .limit(MAX_SPOTIFY_SEARCHES)
    .lean<RadarRelease[]>();
  const artistIds = Map.groupBy(
    await RadarIdentityModel.find({
      deezerId: { $in: releases.map(({ artists }) => artists[0]!.deezerId) },
      // Local IDs do not exist at Spotify.
      artistId: { $not: /^local-/ },
    }).lean(),
    ({ deezerId }) => deezerId!,
  );
  const api = new SpotifyAPI(user._id.toString());
  let found = 0;
  for (const release of releases) {
    try {
      const { album, isByNamesake } = await findAtSpotify(
        api,
        release,
        (artistIds.get(release.artists[0]!.deezerId) ?? []).map(
          ({ artistId }) => artistId,
        ),
      );
      await RadarReleaseModel.updateOne(
        { _id: release._id },
        {
          $set: {
            spotifyCheckedAt: now,
            isByNamesake,
            ...(album
              ? {
                  spotify: {
                    albumId: album.id,
                    images: album.images,
                    totalTracks: album.total_tracks ?? release.tracks ?? 1,
                  },
                }
              : {}),
          },
          $inc: { spotifyChecks: 1 },
        },
      );
      found += album ? 1 : 0;
    } catch (e) {
      // The search links work as well, so there is no hurry.
      logger.info(
        `Radar: Spotify search stopped: ${e instanceof HttpError ? e.status : e}`,
      );
      break;
    }
  }
  return found;
}
