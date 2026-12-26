import {
  AlbumModel,
  ArtistModel,
  InfosModel,
  SkipModel,
  SmartPlaylistModel,
  TrackModel,
  UserModel,
} from "../database/Models";
import { Track } from "../database/schemas/track";
import { chunk } from "../tools/misc";
import { isLocalId } from "./localIds";

// These functions replace provisional data by real data. Each one can stop at
// any point and run again: the provisional document changes last, so it stays
// visible until everything that refers to it is rewritten. Callers must hold
// longWriteDbLock, so that no import adds plays with an old ID meanwhile.

const WRITE_BATCH = 500;

/**
 * Sets or removes the blacklist mark of plays whose artist changed.
 * `plays` selects these plays.
 */
export async function syncBlacklist(plays: object) {
  const users = await UserModel.find(
    { "settings.blacklistedArtists.0": { $exists: true } },
    { "settings.blacklistedArtists": 1 },
  ).lean();
  for (const user of users) {
    const { blacklistedArtists } = user.settings;
    await InfosModel.updateMany(
      {
        $and: [plays],
        owner: user._id,
        primaryArtistId: { $in: blacklistedArtists },
        blacklistedBy: { $exists: false },
      },
      { $set: { blacklistedBy: ["artist"] } },
    );
    await InfosModel.updateMany(
      {
        $and: [plays],
        owner: user._id,
        primaryArtistId: { $nin: blacklistedArtists },
        blacklistedBy: { $exists: true },
      },
      { $unset: { blacklistedBy: 1 } },
    );
  }
}

/**
 * Replaces provisional artists by real ones. Only provisional documents refer
 * to a local artist, and they have exactly one artist, so whole lists can be
 * replaced.
 */
export async function mergeArtists(realIdByLocalId: Map<string, string>) {
  for (const pairs of chunk([...realIdByLocalId], WRITE_BATCH)) {
    if (pairs.length === 0) {
      return;
    }
    const ordered = { ordered: false };
    await TrackModel.bulkWrite(
      pairs.map(([local, real]) => ({
        updateMany: {
          filter: { artists: local },
          update: { $set: { artists: [real] } },
        },
      })),
      ordered,
    );
    await AlbumModel.bulkWrite(
      pairs.map(([local, real]) => ({
        updateMany: {
          filter: { artists: local },
          update: { $set: { artists: [real] } },
        },
      })),
      ordered,
    );
    await InfosModel.bulkWrite(
      pairs.map(([local, real]) => ({
        updateMany: {
          filter: { primaryArtistId: local },
          update: { $set: { primaryArtistId: real, artistIds: [real] } },
        },
      })),
      ordered,
    );
    await SkipModel.bulkWrite(
      pairs.map(([local, real]) => ({
        updateMany: {
          filter: { primaryArtistId: local },
          update: { $set: { primaryArtistId: real } },
        },
      })),
      ordered,
    );
    const localIds = pairs.map(([local]) => local);
    await mergeBlacklists(realIdByLocalId, localIds);
    await mergeSeeds(realIdByLocalId, localIds);
    await syncBlacklist({
      primaryArtistId: { $in: pairs.map(([, real]) => real) },
    });
    await ArtistModel.deleteMany({ id: { $in: localIds } });
  }
}

/** The mixes that start from a provisional artist start from the real one. */
async function mergeSeeds(
  realIdByLocalId: Map<string, string>,
  localIds: string[],
) {
  const mixes = await SmartPlaylistModel.find(
    { "definition.seeds.id": { $in: localIds } },
    { "definition.seeds": 1 },
  ).lean();
  for (const { _id, definition } of mixes) {
    const seeds = (definition.seeds as { type: string; id: string }[]).map(
      (seed) => ({ ...seed, id: realIdByLocalId.get(seed.id) ?? seed.id }),
    );
    await SmartPlaylistModel.updateOne(
      { _id },
      { $set: { "definition.seeds": seeds } },
    );
  }
}

async function mergeBlacklists(
  realIdByLocalId: Map<string, string>,
  localIds: string[],
) {
  const field = "settings.blacklistedArtists";
  const users = await UserModel.find(
    { [field]: { $in: localIds } },
    { [field]: 1 },
  ).lean();
  for (const user of users) {
    const merged = user.settings.blacklistedArtists.filter((id) =>
      localIds.includes(id),
    );
    await UserModel.updateOne(
      { _id: user._id },
      {
        $addToSet: {
          [field]: { $each: merged.map((id) => realIdByLocalId.get(id)!) },
        },
      },
    );
    await UserModel.updateOne(
      { _id: user._id },
      { $pull: { [field]: { $in: merged } } },
    );
  }
}

/**
 * Blacklists the real artists of tracks whose artist has another name than in
 * the streaming history, for the users who blacklisted the provisional one.
 * That one stays on the list, for its other tracks.
 */
export async function blacklistRenamedArtists(
  realIdsByLocalId: Map<string, Set<string>>,
) {
  const field = "settings.blacklistedArtists";
  const localIds = [...realIdsByLocalId.keys()];
  const users = await UserModel.find(
    { [field]: { $in: localIds } },
    { [field]: 1 },
  ).lean();
  for (const user of users) {
    const realIds = user.settings.blacklistedArtists.flatMap((id) => [
      ...(realIdsByLocalId.get(id) ?? []),
    ]);
    await UserModel.updateOne(
      { _id: user._id },
      { $addToSet: { [field]: { $each: realIds } } },
    );
    // The real artist can have other plays already.
    await syncBlacklist({ primaryArtistId: { $in: realIds } });
  }
}

/** Replaces provisional albums by real ones. */
export async function mergeAlbums(realIdByLocalId: Map<string, string>) {
  for (const pairs of chunk([...realIdByLocalId], WRITE_BATCH)) {
    if (pairs.length === 0) {
      return;
    }
    await TrackModel.bulkWrite(
      pairs.map(([local, real]) => ({
        updateMany: {
          filter: { album: local },
          update: { $set: { album: real } },
        },
      })),
      { ordered: false },
    );
    await InfosModel.bulkWrite(
      pairs.map(([local, real]) => ({
        updateMany: {
          filter: { albumId: local },
          update: { $set: { albumId: real } },
        },
      })),
      { ordered: false },
    );
    await InfosModel.bulkWrite(
      pairs.map(([local, real]) => ({
        updateMany: {
          filter: { releaseId: local },
          update: { $set: { releaseId: real } },
        },
      })),
      { ordered: false },
    );
    await AlbumModel.deleteMany({ id: { $in: pairs.map(([local]) => local) } });
  }
}

/**
 * Replaces provisional tracks by the real `tracks` with the same IDs, also in
 * the plays and skips.
 */
export async function resolveTracks(provisional: Track[], tracks: Track[]) {
  const trackById = new Map(tracks.map((track) => [track.id, track]));
  for (const part of chunk(provisional, WRITE_BATCH)) {
    if (part.length === 0) {
      return;
    }
    const resolved = part.map((track) => trackById.get(track.id)!);
    await InfosModel.bulkWrite(
      resolved.map((track) => ({
        updateMany: {
          filter: { id: track.id },
          update: {
            $set: {
              albumId: track.album,
              primaryArtistId: track.artists[0]!,
              artistIds: track.artists,
              durationMs: track.duration_ms,
            },
            // Belongs to the old album. The duplicates job sets it again.
            $unset: { releaseId: 1 },
          },
        },
      })),
      { ordered: false },
    );
    await SkipModel.bulkWrite(
      part.map((old) => ({
        updateMany: {
          filter: { primaryArtistId: old.artists[0]!, id: old.id },
          update: {
            $set: { primaryArtistId: trackById.get(old.id)!.artists[0]! },
          },
        },
      })),
      { ordered: false },
    );
    await syncBlacklist({ id: { $in: part.map((track) => track.id) } });
    await TrackModel.bulkWrite(
      resolved.map((track) => ({
        updateOne: {
          filter: { id: track.id },
          update: { $set: withoutUndefined(track), $unset: { provisional: 1 } },
        },
      })),
      { ordered: false },
    );
  }
  await deleteUnusedLocals(
    provisional.map((track) => track.album).filter(isLocalId),
    provisional.flatMap((track) => track.artists).filter(isLocalId),
  );
}

// MongoDB would store undefined values as null.
const withoutUndefined = (item: object) =>
  Object.fromEntries(
    Object.entries(item).filter(([, value]) => value !== undefined),
  );

/**
 * Deletes those of the provisional albums and artists that no track uses any
 * more. This happens when the real names differ from those of the streaming
 * history, so that a resolved track does not lead to a merge.
 */
export async function deleteUnusedLocals(
  localAlbums: string[],
  localArtists: string[],
) {
  const usedAlbums = await TrackModel.distinct("album", {
    album: { $in: localAlbums },
  });
  await AlbumModel.deleteMany({ id: { $in: localAlbums, $nin: usedAlbums } });
  await InfosModel.updateMany(
    { releaseId: { $in: localAlbums, $nin: usedAlbums } },
    { $unset: { releaseId: 1 } },
  );

  const used = await Promise.all([
    TrackModel.distinct("artists", { artists: { $in: localArtists } }),
    AlbumModel.distinct("artists", { artists: { $in: localArtists } }),
    // The settings page still shows a blacklisted artist.
    UserModel.distinct("settings.blacklistedArtists"),
  ]);
  await ArtistModel.deleteMany({
    id: { $in: localArtists, $nin: used.flat() },
  });
}
