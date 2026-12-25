import { AnyBulkWriteOperation } from "mongoose";

import {
  AlbumModel,
  InfosModel,
  InsightReportModel,
  RecapModel,
  TrackModel,
} from "../../database/Models";
import { Infos } from "../../database/schemas/info";
import { registerJob } from "../../jobs/scheduler";
import { isUnknownName } from "../../spotify/unknownNames";
import { longWriteDbLock } from "../../tools/lock";
import { Candidate, findMainIds, normaliseName } from "./groups";

export const DUPLICATES_JOB = "duplicates";

const DAY_MS = 24 * 60 * 60 * 1000;
/** Longest difference between two releases of one recording. */
const MAX_DURATION_DIFFERENCE_MS = 3000;
const BATCH = { batchSize: 20_000 };

/** The plays of one ID, and which main ID they have now. */
interface Played {
  _id: string;
  plays: number;
  marked: number;
  min: string | null;
  max: string | null;
}

interface Song extends Candidate {
  durationMs: number;
}

interface Album extends Candidate {
  type?: string;
  year?: string;
  songs: Set<string>;
}

const sameSong = (song: Song, main: Song) =>
  Math.abs(song.durationMs - main.durationMs) <= MAX_DURATION_DIFFERENCE_MS;

/**
 * Some artists have several albums with one name, often their own. Those are
 * from different years and have no song in common.
 */
const sameAlbum = (album: Album, main: Album) =>
  !(album.type && main.type && album.type !== main.type) &&
  !(
    album.year &&
    main.year &&
    album.year !== main.year &&
    album.songs.isDisjointFrom(main.songs)
  );

const readPlayed = (field: "id" | "albumId", mainField: string) =>
  InfosModel.aggregate<Played>([
    {
      $group: {
        _id: `$${field}`,
        plays: { $sum: 1 },
        marked: { $sum: { $cond: [{ $gt: [`$${mainField}`, null] }, 1, 0] } },
        min: { $min: `$${mainField}` },
        max: { $max: `$${mainField}` },
      },
    },
  ]);

/** Writes only what differs, so that a run without news writes nothing. */
async function writeMainIds(
  field: "id" | "albumId",
  mainField: "songId" | "releaseId",
  played: Played[],
  mainIds: Map<string, string>,
) {
  const operations = played.flatMap<AnyBulkWriteOperation<Infos>>(
    ({ _id, plays, marked, min, max }) => {
      const main = mainIds.get(_id);
      if (main === undefined) {
        return marked === 0
          ? []
          : [
              {
                updateMany: {
                  filter: { [field]: _id, [mainField]: { $exists: true } },
                  update: { $unset: { [mainField]: 1 } },
                },
              },
            ];
      }
      return marked === plays && min === main && max === main
        ? []
        : [
            {
              updateMany: {
                filter: { [field]: _id, [mainField]: { $ne: main } },
                update: { $set: { [mainField]: main } },
              },
            },
          ];
    },
  );
  if (operations.length === 0) {
    return 0;
  }
  const { modifiedCount } = await InfosModel.bulkWrite(operations, {
    ordered: false,
  });
  return modifiedCount;
}

async function findSongs(played: Played[]) {
  const tracks = await TrackModel.find(
    {},
    {
      _id: 0,
      id: 1,
      name: 1,
      album: 1,
      duration_ms: 1,
      artists: { $slice: 1 },
    },
  )
    .lean()
    .batchSize(BATCH.batchSize);
  const byId = new Map(tracks.map((track) => [track.id, track]));
  const mains = new Set(played.map(({ max }) => max));
  const songs = played.flatMap(({ _id, plays }): Song[] => {
    const track = byId.get(_id);
    return track && !isUnknownName(track.name) && track.artists[0]
      ? [
          {
            id: _id,
            key: `${track.artists[0]}\n${normaliseName(track.name)}`,
            plays,
            isMain: mains.has(_id),
            durationMs: track.duration_ms,
          },
        ]
      : [];
  });
  return { tracks, mainIds: findMainIds(songs, sameSong) };
}

async function findAlbums(
  played: Played[],
  tracks: { album: string; name: string }[],
) {
  const albums = await AlbumModel.find(
    {},
    {
      _id: 0,
      id: 1,
      name: 1,
      album_type: 1,
      release_date: 1,
      artists: { $slice: 1 },
    },
  )
    .lean()
    .batchSize(BATCH.batchSize);
  const byId = new Map(albums.map((album) => [album.id, album]));
  const songs = new Map<string, Set<string>>();
  for (const { album, name } of tracks) {
    if (!isUnknownName(name)) {
      const names = songs.get(album) ?? new Set();
      songs.set(album, names.add(normaliseName(name)));
    }
  }
  const mains = new Set(played.map(({ max }) => max));
  const candidates = played.flatMap(({ _id, plays }): Album[] => {
    const album = byId.get(_id);
    return album && !isUnknownName(album.name) && album.artists[0]
      ? [
          {
            id: _id,
            key: `${album.artists[0]}\n${normaliseName(album.name)}`,
            plays,
            isMain: mains.has(_id),
            type: album.album_type,
            year: album.release_date?.slice(0, 4),
            songs: songs.get(_id) ?? new Set(),
          },
        ]
      : [];
  });
  return findMainIds(candidates, sameAlbum);
}

/**
 * Spotify has several IDs for the same song or album. Marks the plays of the
 * others with the main ID, so that the statistics count them together.
 */
export function updateDuplicates() {
  // An import or the metadata job must not change the IDs meanwhile.
  return longWriteDbLock.run(async () => {
    const playedSongs = await readPlayed("id", "songId");
    const { tracks, mainIds: songs } = await findSongs(playedSongs);
    const playedAlbums = await readPlayed("albumId", "releaseId");
    const albums = await findAlbums(playedAlbums, tracks);
    const changed =
      (await writeMainIds("id", "songId", playedSongs, songs)) +
      (await writeMainIds("albumId", "releaseId", playedAlbums, albums));
    if (changed > 0) {
      // Recaps and Insights count songs, and the plays stay the same in number.
      await RecapModel.deleteMany({});
      await InsightReportModel.updateMany({}, { $set: { fingerprint: "" } });
    }
    return `${songs.size} songs and ${albums.size} albums have another main ID, ${changed} changes`;
  });
}

export function registerDuplicatesJobs() {
  registerJob({
    name: DUPLICATES_JOB,
    description: "Counts the releases of a song or album together",
    everyMs: DAY_MS,
    run: updateDuplicates,
  });
}
