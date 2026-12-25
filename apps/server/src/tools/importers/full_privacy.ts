import { unlink } from "fs/promises";

import { Types } from "mongoose";

import { storeFirstListenedAtIfLess } from "../../database";
import { insertNew } from "../../database/insertNew";
import {
  InfosModel,
  SkipModel,
  TrackModel,
  UserModel,
} from "../../database/Models";
import {
  setImporterStateBulk,
  setImporterStateCurrent,
} from "../../database/queries/importer";
import { Infos } from "../../database/schemas/info";
import { Skip } from "../../database/schemas/skip";
import { Track } from "../../database/schemas/track";
import { User } from "../../database/schemas/user";
import { longWriteDbLock } from "../lock";
import { logger } from "../logger";
import { minOfArray } from "../misc";
import { compact } from "../utils";
import { ExportedCatalog } from "./exportedCatalog";
import { ExportedPlay, PlayDetails, readExportFile } from "./exportedPlays";
import { FullPrivacyImporterState, HistoryImporter } from "./types";

const PLAYS_PER_BATCH = 1000;
// A shorter play is a skip, like in Spotify's list of recent plays.
const MIN_PLAY_MS = 30 * 1000;
// Two plays of a track that are closer than this are the same play.
const DUPLICATE_MS = 60 * 1000;

type StoredPlay = Infos & { _id: Types.ObjectId };

/** A play of the batch or of the database, at a time. */
interface KnownPlay {
  time: number;
  stored?: StoredPlay;
  /** The exported play that is closest to the stored one. */
  match?: ExportedPlay;
}

function closestPlay(plays: KnownPlay[], time: number) {
  const close = plays.filter(
    (play) => Math.abs(play.time - time) <= DUPLICATE_MS,
  );
  const closest = minOfArray(close, (play) => Math.abs(play.time - time));
  return closest ? close[closest.minIndex] : undefined;
}

/** The details of `play` that the stored play does not have. */
function missingDetails(stored: StoredPlay, { details }: ExportedPlay) {
  return Object.fromEntries(
    Object.entries(details).filter(
      ([field, value]) =>
        value !== undefined && stored[field as keyof PlayDetails] == null,
    ),
  );
}

/**
 * Imports the extended streaming history without any Spotify request. Tracks
 * that are not in the database are stored with what the history knows, and
 * the metadata job completes them later.
 *
 * Every step can run again without a change, so an import that was
 * interrupted continues from the last saved position.
 */
export class FullPrivacyImporter implements HistoryImporter<"full-privacy"> {
  private readonly userId: string;

  private readonly owner: Types.ObjectId;

  private readonly catalog = new ExportedCatalog();

  private files: { path: string; count: number }[] = [];

  private current = 0;

  constructor(user: User) {
    this.owner = user._id;
    this.userId = user._id.toString();
  }

  private get total() {
    return this.files.reduce((sum, file) => sum + file.count, 0);
  }

  /** Checks all files and collects their tracks. */
  init = async (
    existingState: FullPrivacyImporterState | null,
    filePaths: string[],
  ) => {
    try {
      // Only one file at a time is in memory: all of them take more than the
      // server may have.
      for (const path of filePaths) {
        const plays = await readExportFile(path);
        for (const play of compact(plays)) {
          this.catalog.add(play);
        }
        this.files.push({ path, count: plays.length });
      }
    } catch (e) {
      logger.error(
        "The import files are not an extended streaming history. If you submitted the right files, please open an issue with this error",
        e,
      );
      return null;
    }
    // An older version that ran in between keeps `method`, but sets
    // `playOrder` and counts in its own order. Then start again.
    if (existingState?.method === "bulk" && !existingState.playOrder) {
      this.current = existingState.current;
    }
    return { total: this.total };
  };

  run = async (id: string) => {
    await setImporterStateBulk(id, this.current, this.total);
    await this.catalog.store();

    let fileStart = 0;
    for (const { path, count } of this.files) {
      const fileEnd = fileStart + count;
      if (this.current < fileEnd) {
        const plays = await readExportFile(path);
        while (this.current < fileEnd) {
          const start = this.current - fileStart;
          const batch = plays.slice(start, start + PLAYS_PER_BATCH);
          // The lock keeps the album and artist IDs of the tracks from
          // changing while plays with these IDs are stored.
          await longWriteDbLock.run(() => this.storePlays(compact(batch)));
          this.current += batch.length;
          // Save the position only after the plays are stored.
          await setImporterStateCurrent(id, this.current);
        }
      }
      fileStart = fileEnd;
    }
    return true;
  };

  private async storePlays(plays: ExportedPlay[]) {
    if (plays.length === 0) {
      return;
    }
    const tracks = await TrackModel.find(
      { id: { $in: [...new Set(plays.map((play) => play.trackId))] } },
      { _id: 0, id: 1, album: 1, artists: 1, duration_ms: 1 },
    ).lean<Track[]>();
    const trackById = new Map(tracks.map((track) => [track.id, track]));

    await insertNew(
      SkipModel,
      plays
        .filter((play) => play.msPlayed < MIN_PLAY_MS)
        .map(
          (play): Skip => ({
            owner: this.owner,
            id: play.trackId,
            primaryArtistId: trackById.get(play.trackId)!.artists[0]!,
            played_at: play.playedAt,
            msPlayed: play.msPlayed,
            reasonEnd: play.details.reasonEnd,
          }),
        ),
    );

    const longPlays = plays.filter((play) => play.msPlayed >= MIN_PLAY_MS);
    const first = minOfArray(longPlays, (play) => play.playedAt.getTime());
    if (!first) {
      return;
    }
    const newPlays = await this.addToStoredPlays(longPlays);
    const user = await UserModel.findById(this.owner, {
      "settings.blacklistedArtists": 1,
    }).lean();
    const blacklist = new Set(user?.settings.blacklistedArtists);
    await InfosModel.insertMany(
      newPlays.map((play) => {
        const track = trackById.get(play.trackId)!;
        const primaryArtistId = track.artists[0]!;
        return {
          ...play.details,
          owner: this.owner,
          id: track.id,
          albumId: track.album,
          primaryArtistId,
          artistIds: track.artists,
          durationMs: track.duration_ms,
          played_at: play.playedAt,
          ...(blacklist.has(primaryArtistId)
            ? { blacklistedBy: "artist" as const }
            : {}),
        };
      }),
      { ordered: false },
    );
    await storeFirstListenedAtIfLess(this.userId, new Date(first.min));
  }

  /**
   * Adds the missing details to the plays that are stored already, for
   * example recorded ones, and returns the plays that are new.
   */
  private async addToStoredPlays(plays: ExportedPlay[]) {
    const times = plays.map((play) => play.playedAt.getTime());
    const stored = await InfosModel.find({
      owner: this.owner,
      id: { $in: [...new Set(plays.map((play) => play.trackId))] },
      played_at: {
        $gte: new Date(Math.min(...times) - DUPLICATE_MS),
        $lte: new Date(Math.max(...times) + DUPLICATE_MS),
      },
    }).lean<StoredPlay[]>();

    const knownById = new Map<string, KnownPlay[]>(
      plays.map((play) => [play.trackId, []]),
    );
    for (const play of stored) {
      knownById
        .get(play.id)!
        .push({ time: play.played_at.getTime(), stored: play });
    }

    const newPlays: ExportedPlay[] = [];
    const matched = new Set<KnownPlay>();
    for (const play of plays) {
      const known = knownById.get(play.trackId)!;
      const time = play.playedAt.getTime();
      const closest = closestPlay(known, time);
      if (!closest) {
        known.push({ time });
        newPlays.push(play);
        continue;
      }
      if (
        closest.stored &&
        (!closest.match ||
          Math.abs(closest.match.playedAt.getTime() - closest.time) >
            Math.abs(time - closest.time))
      ) {
        closest.match = play;
        matched.add(closest);
      }
    }

    const updates = [...matched].flatMap((known) => {
      const details = missingDetails(known.stored!, known.match!);
      return Object.keys(details).length > 0
        ? [
            {
              updateOne: {
                filter: { _id: known.stored!._id },
                update: { $set: details },
              },
            },
          ]
        : [];
    });
    if (updates.length > 0) {
      await InfosModel.bulkWrite(updates, { ordered: false });
    }
    return newPlays;
  }

  cleanup = async (filePaths: string[]) => {
    await Promise.all(filePaths.map((f) => unlink(f)));
  };
}
