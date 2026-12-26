import {
  AlbumModel,
  ArtistModel,
  InfosModel,
  LibraryItemModel,
  RadarMarkModel,
  RadarReleaseModel,
  TrackModel,
} from "../../database/Models";
import {
  RadarArtist,
  RadarIdentity,
  RadarRelease,
  ReleaseType,
} from "../../database/schemas/radar";
import { SpotifyImage } from "../../database/schemas/types";
import { describeInterest, isWatched } from "./artists";
import { getToday, getUserArtists, toObjectId } from "./concerts";
import { isNewEdition, releaseKey } from "./releaseTitles";
import { radarSettings } from "./settings";
import { addDays, daysBetween } from "./time";

export interface ReleaseView {
  id: string;
  title: string;
  type: ReleaseType;
  releaseDate: string;
  /** The release date is in the future. */
  announced: boolean;
  images: SpotifyImage[];
  tracks?: number;
  artists: { name: string; artistId?: string }[];
  /** The user's artist is only a guest on it. */
  isFeature: boolean;
  /** A deluxe or remastered version of an older release. */
  isNewEdition: boolean;
  /** The user's artist, and why it is watched. */
  reason: { artistId: string; artist: string; text: string };
  /** Opens the release at Spotify, or a search for it. */
  spotifyUrl: string;
  /** Known only when the release was found at Spotify. */
  spotifyId?: string;
  deezerUrl: string;
  /** The user played a song of it. */
  listened: boolean;
  inLibrary: boolean;
  seen: boolean;
}

export const RELEASE_DAYS = 90;
/** Versions that come out within this time are one release. */
const SAME_RELEASE_DAYS = 45;

const kindOf = (type: ReleaseType) => (type === "album" ? "album" : "small");

/**
 * Finds the versions of the same release: clean and explicit, sped up, or a
 * deluxe edition a few days later. Each group has the best version first.
 */
export function groupVersions(releases: RadarRelease[]): RadarRelease[][] {
  const groups: RadarRelease[][] = [];
  const byKey = new Map<string, RadarRelease[][]>();
  const oldestFirst = releases.toSorted(
    (a, b) =>
      a.releaseDate.localeCompare(b.releaseDate) ||
      a.deezerId.localeCompare(b.deezerId),
  );
  for (const release of oldestFirst) {
    const key = [
      release.artists[0]!.deezerId,
      kindOf(release.type),
      releaseKey(release.title),
    ].join("|");
    const group = byKey
      .get(key)
      ?.find(
        ([first]) =>
          daysBetween(first!.releaseDate, release.releaseDate) <=
          SAME_RELEASE_DAYS,
      );
    if (group) {
      group.push(release);
    } else {
      const added = [release];
      groups.push(added);
      byKey.set(key, [...(byKey.get(key) ?? []), added]);
    }
  }
  const quality = (release: RadarRelease) =>
    (release.spotify ? 4 : 0) +
    (release.explicit ? 2 : 0) +
    // The plain title is the main version.
    (/[([]| - /.test(release.title) ? 0 : 1);
  return groups.map((group) =>
    group.toSorted((a, b) => quality(b) - quality(a)),
  );
}

/** A link that opens the release, also when its ID is not known. */
export const getSpotifyUrl = (
  release: Pick<RadarRelease, "title" | "artists" | "spotify">,
) =>
  release.spotify
    ? `https://open.spotify.com/album/${release.spotify.albumId}`
    : `https://open.spotify.com/search/${encodeURIComponent(
        `${release.artists[0]!.name} ${release.title}`,
      )}`;

/**
 * Titles of the albums and songs that the user played since a day, as
 * "artist ID|title". Deezer and Spotify have no ID in common.
 */
async function getPlayedTitles(
  userId: string,
  artistIds: string[],
  since: string,
) {
  const played = await InfosModel.aggregate<{ _id: string }>([
    {
      $match: {
        owner: toObjectId(userId),
        played_at: { $gte: new Date(since) },
        artistIds: { $in: artistIds },
      },
    },
    { $group: { _id: "$id" } },
  ]);
  const tracks = await TrackModel.find(
    { id: { $in: played.map(({ _id }) => _id) } },
    { _id: 0, name: 1, album: 1, artists: 1 },
  ).lean();
  const albums = await AlbumModel.find(
    { id: { $in: tracks.map(({ album }) => album) } },
    { _id: 0, id: 1, name: 1 },
  ).lean();
  const albumNames = new Map(albums.map(({ id, name }) => [id, name]));
  return new Set(
    tracks.flatMap(({ name, album, artists }) =>
      artists.flatMap((artistId) =>
        [name, albumNames.get(album) ?? ""].map(
          (title) => `${artistId}|${releaseKey(title)}`,
        ),
      ),
    ),
  );
}

const MIXED_PAGE_DAYS = 90;
/** Nobody publishes more than one release a week for that long. */
const MAX_RELEASES = 13;

/**
 * Deezer sometimes puts all artists with one name on the same page. Then the
 * list has far too many releases, and only those that were found under the
 * right artist at Spotify can be trusted.
 */
async function getMixedPages(deezerIds: string[], today: string) {
  const recent = await RadarReleaseModel.find(
    {
      releaseDate: { $gte: addDays(today, -MIXED_PAGE_DAYS), $lte: today },
      "artists.0.deezerId": { $in: deezerIds },
    },
    { title: 1, artists: 1 },
  ).lean<Pick<RadarRelease, "title" | "artists">[]>();
  const titles = Map.groupBy(recent, ({ artists }) => artists[0]!.deezerId);
  return new Set(
    [...titles].flatMap(([deezerId, releases]) =>
      new Set(releases.map(({ title }) => releaseKey(title))).size >
      MAX_RELEASES
        ? [deezerId]
        : [],
    ),
  );
}

async function toReleaseViews(
  userId: string,
  releases: RadarRelease[],
  artists: RadarArtist[],
  identities: Map<string, RadarIdentity>,
  today: string,
): Promise<ReleaseView[]> {
  const byDeezerId = new Map<string, RadarArtist>();
  for (const artist of artists) {
    const deezerId = identities.get(artist.artistId)?.deezerId;
    const other = deezerId && byDeezerId.get(deezerId);
    if (deezerId && (!other || other.score < artist.score)) {
      byDeezerId.set(deezerId, artist);
    }
  }
  const groups = groupVersions(releases);
  const shown = groups.flatMap((versions) => {
    const release = versions[0]!;
    const own = release.artists
      .flatMap(({ deezerId }) => byDeezerId.get(deezerId) ?? [])
      .sort((a, b) => b.score - a.score)[0];
    const guest = release.guests
      .flatMap(({ deezerId }) => byDeezerId.get(deezerId) ?? [])
      .sort((a, b) => b.score - a.score)[0];
    const artist = own ?? guest;
    return artist
      ? [{ versions, release, artist, isFeature: own === undefined }]
      : [];
  });
  if (shown.length === 0) {
    return [];
  }

  const oldest = shown.reduce(
    (first, { versions }) =>
      versions.reduce(
        (min, { releaseDate }) => (releaseDate < min ? releaseDate : min),
        first,
      ),
    today,
  );
  const owner = toObjectId(userId);
  const [played, marks, library] = await Promise.all([
    getPlayedTitles(
      userId,
      [...new Set(shown.flatMap(({ artist }) => artist.artistIds))],
      oldest,
    ),
    RadarMarkModel.find({
      owner,
      mark: "seen",
      target: { $in: releases.map(({ _id }) => _id) },
    }).lean(),
    LibraryItemModel.find(
      {
        owner,
        kind: "album",
        removedAt: null,
        id: { $in: releases.flatMap(({ spotify }) => spotify?.albumId ?? []) },
      },
      { id: 1 },
    ).lean(),
  ]);
  const seen = new Set(marks.map(({ target }) => target.toString()));
  const saved = new Set(library.map(({ id }) => id));

  return shown
    .map(({ versions, release, artist, isFeature }): ReleaseView => {
      // The first version sets the date.
      const releaseDate = versions.reduce(
        (first, version) =>
          version.releaseDate < first ? version.releaseDate : first,
        release.releaseDate,
      );
      return {
        id: release._id.toString(),
        title: release.title,
        type: release.type,
        releaseDate,
        announced: releaseDate > today,
        images: release.cover
          ? [{ url: release.cover, width: 500, height: 500 }]
          : (release.spotify?.images ?? []),
        tracks: release.tracks,
        artists: [
          ...release.artists,
          // The title often does not name the guest.
          ...(isFeature ? release.guests : []),
        ].map(({ deezerId, name }) => ({
          name,
          artistId: byDeezerId.get(deezerId)?.artistId,
        })),
        isFeature,
        isNewEdition: isNewEdition(release.title),
        reason: {
          artistId: artist.artistId,
          artist: artist.name,
          text: describeInterest(artist),
        },
        spotifyUrl: getSpotifyUrl(release),
        spotifyId: release.spotify?.albumId,
        deezerUrl: release.url,
        listened: versions.some((version) =>
          artist.artistIds.some((id) =>
            played.has(`${id}|${releaseKey(version.title)}`),
          ),
        ),
        inLibrary: versions.some(
          ({ spotify }) => spotify && saved.has(spotify.albumId),
        ),
        seen: versions.some(({ _id }) => seen.has(_id.toString())),
      };
    })
    .sort(
      (a, b) =>
        b.releaseDate.localeCompare(a.releaseDate) ||
        Number(a.isFeature) - Number(b.isFeature) ||
        a.title.localeCompare(b.title),
    );
}

const MAX_RELEASES_PER_DAY = 4;

/**
 * When an artist changes the label, all old releases come again on one day,
 * with the date of that day.
 */
const withoutOldCatalogues = (releases: RadarRelease[]) =>
  [
    ...Map.groupBy(
      releases,
      ({ artists, releaseDate }) => `${artists[0]!.deezerId}|${releaseDate}`,
    ).values(),
  ].flatMap((sameDay) =>
    new Set(sameDay.map(({ title }) => releaseKey(title))).size >
    MAX_RELEASES_PER_DAY
      ? []
      : sameDay,
  );

async function findReleases(deezerIds: string[], since: string, today: string) {
  const [releases, mixedPages] = await Promise.all([
    RadarReleaseModel.find({
      releaseDate: { $gte: since },
      isByNamesake: { $ne: true },
      $or: [
        { "artists.deezerId": { $in: deezerIds } },
        { "guests.deezerId": { $in: deezerIds } },
      ],
    }).lean<RadarRelease[]>(),
    getMixedPages(deezerIds, today),
  ]);
  return withoutOldCatalogues(releases).filter(
    ({ spotify, artists }) => spotify || !mixedPages.has(artists[0]!.deezerId),
  );
}

const getDeezerIds = (
  artists: RadarArtist[],
  identities: Map<string, RadarIdentity>,
) =>
  artists.flatMap(({ artistId }) => identities.get(artistId)?.deezerId ?? []);

/** Announced and new releases of the watched artists, newest first. */
export async function getReleasesPage(
  userId: string,
  { days = RELEASE_DAYS }: { days?: number } = {},
  now = new Date(),
) {
  const { place } = await radarSettings.get(userId);
  const today = getToday(place, now);
  const { artists, identities } = await getUserArtists(userId);
  const watched = artists.filter(isWatched);
  const ids = getDeezerIds(watched, identities);
  const releases = await findReleases(ids, addDays(today, -days), today);
  const checks = watched.flatMap(
    ({ artistId }) =>
      identities.get(artistId)?.releasesCheckedAt?.getTime() ?? [],
  );
  return {
    releases: await toReleaseViews(
      userId,
      releases,
      watched,
      identities,
      today,
    ),
    /** Artists whose releases can be found, and those checked already. */
    artists: watched.length,
    checked: checks.length,
    checkedAt: checks.length > 0 ? new Date(Math.max(...checks)) : undefined,
  };
}

/** The stored releases of one artist, watched or not. */
export async function getArtistReleases(
  userId: string,
  artistId: string,
  now = new Date(),
) {
  const { place } = await radarSettings.get(userId);
  const { artists, identities } = await getUserArtists(userId);
  const own = artists.filter(({ artistIds }) => artistIds.includes(artistId));
  const ids = getDeezerIds(own, identities);
  const today = getToday(place, now);
  return ids.length === 0
    ? []
    : toReleaseViews(
        userId,
        await findReleases(ids, "0", today),
        own,
        identities,
        today,
      );
}

/** Marks releases as seen or not seen. */
export async function markReleases(
  userId: string,
  releaseIds: string[],
  seen: boolean,
) {
  const owner = toObjectId(userId);
  const targets = releaseIds.map(toObjectId);
  if (!seen) {
    await RadarMarkModel.deleteMany({
      owner,
      target: { $in: targets },
      mark: "seen",
    });
    return;
  }
  const known = await RadarReleaseModel.find(
    { _id: { $in: targets } },
    { _id: 1 },
  ).lean();
  await RadarMarkModel.bulkWrite(
    known.map(({ _id: target }) => ({
      updateOne: {
        filter: { owner, target },
        update: {
          $set: { mark: "seen" },
          $setOnInsert: { createdAt: new Date() },
        },
        upsert: true,
      },
    })),
    { ordered: false },
  );
}

/** The watched artists and those that the user pinned or muted. */
export async function getArtistsPage(userId: string) {
  const { artists, identities } = await getUserArtists(userId);
  const shown = artists.filter(
    (artist) => artist.choice !== undefined || isWatched(artist),
  );
  const pictures = await ArtistModel.find(
    { id: { $in: shown.map(({ artistId }) => artistId) } },
    { _id: 0, id: 1, images: 1 },
  ).lean<{ id: string; images?: SpotifyImage[] }[]>();
  const images = new Map(pictures.map(({ id, images: all }) => [id, all]));
  return {
    artists: shown
      .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
      .map((artist) => ({
        id: artist.artistId,
        name: artist.name,
        images: images.get(artist.artistId)?.length
          ? images.get(artist.artistId)!
          : toImages(identities.get(artist.artistId)?.image),
        score: artist.score,
        reason: describeInterest({ ...artist, choice: undefined }),
        choice: artist.choice,
        /** Without this, new releases cannot be found. */
        hasReleases: Boolean(identities.get(artist.artistId)?.deezerId),
      })),
  };
}

const toImages = (url: string | undefined): SpotifyImage[] =>
  url ? [{ url, width: 250, height: 250 }] : [];
