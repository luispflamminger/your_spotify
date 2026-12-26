import { setImmediate } from "timers/promises";

import { Types } from "mongoose";

import {
  AlbumModel,
  ArtistGenresModel,
  ArtistModel,
  InfosModel,
  InsightReportModel,
  SkipModel,
  TrackModel,
  UserModel,
} from "../../database/Models";
import {
  INSIGHT_REPORTS,
  InsightReportName,
} from "../../database/schemas/insights";
import { User } from "../../database/schemas/user";
import { logger } from "../../tools/logger";
import { ArtistGenre, getArtistGenres } from "../genres";
import { discoveryReport, DiscoveryReport } from "./discovery";
import { Entities, getEntities } from "./entities";
import { History, loadHistory, zoneOf } from "./history";
import { lifeReport, LifeReport } from "./life";
import { placesReport, PlacesReport, Soundtrack } from "./places";
import { recordsReport, RecordsReport } from "./records";
import { rhythmReport, RhythmReport } from "./rhythm";
import { DAY_MS } from "./time";

export interface Reports {
  life: LifeReport;
  rhythm: RhythmReport;
  places: PlacesReport;
  discovery: DiscoveryReport;
  records: RecordsReport;
}

/** Increase it when a report changes, so that all are computed again. */
const VERSION = 3;

const SONGS_SHOWN = 10;
const SONGS_PER_PLACE_SHOWN = 5;

const BUILDERS: {
  [Name in InsightReportName]: (
    history: History,
    genres: Map<string, ArtistGenre[]>,
  ) => Reports[Name];
} = {
  life: lifeReport,
  rhythm: rhythmReport,
  places: placesReport,
  discovery: discoveryReport,
  records: recordsReport,
};

const shownOf = ({ artistIds, songIds }: Soundtrack) => ({
  artistIds,
  songIds: songIds.slice(0, SONGS_PER_PLACE_SHOWN),
});

const merge = (lists: { artistIds: string[]; songIds: string[] }[]) => ({
  artistIds: lists.flatMap((list) => list.artistIds),
  songIds: lists.flatMap((list) => list.songIds),
});

const present = (ids: (string | undefined)[]) =>
  ids.filter((id) => id !== undefined);

/** The artists and songs that the page shows, not all of its playlists. */
const SHOWN: {
  [Name in InsightReportName]: (report: Reports[Name]) => {
    artistIds?: string[];
    songIds?: string[];
  };
} = {
  life: ({ artists, eras, firstPlays }) => ({
    artistIds: [
      ...artists.map((artist) => artist.id),
      ...firstPlays.map((first) => first.artistId),
    ],
    songIds: [
      ...firstPlays.map((first) => first.songId),
      ...eras.flatMap((era) => era.songIds.slice(0, SONGS_SHOWN)),
    ],
  }),
  rhythm: () => ({}),
  places: ({ countries, trips }) =>
    merge([...countries, ...trips].map(shownOf)),
  discovery: (report) => ({
    artistIds: report.comebacks.map((comeback) => comeback.artistId),
    songIds: [
      ...report.forgotten.slice(0, SONGS_SHOWN),
      ...report.oneHits,
      ...report.obsessions,
      ...(report.skips?.always ?? []),
      ...(report.skips?.never ?? []),
    ].map((entry) => entry.songId),
  }),
  records: ({ records, milestones }) => ({
    artistIds: present(records.map((record) => record.artistId)),
    songIds: present([...records, ...milestones].map((entry) => entry.songId)),
  }),
};

/**
 * Changes when the reports of the user are out of date: with each new,
 * deleted or completed play, after an import, on a new day, and with the
 * settings that they use. It costs only counts in indexes, so each request
 * can check it.
 */
async function getFingerprint(user: User) {
  const owner = user._id;
  const zone = zoneOf(user);
  const [plays, newest, skips, tracks, albums, artists, genres] =
    await Promise.all([
      InfosModel.countDocuments({ owner }),
      InfosModel.findOne({ owner }, { played_at: 1, _id: 0 })
        .sort({ played_at: -1 })
        .lean(),
      SkipModel.countDocuments({ owner }),
      // When real data replaces a provisional entry, the IDs in plays change.
      TrackModel.countDocuments({ provisional: true }),
      AlbumModel.countDocuments({ provisional: true }),
      ArtistModel.countDocuments({ provisional: true }),
      ArtistGenresModel.countDocuments({ "genres.0": { $exists: true } }),
    ]);
  if (plays === 0) {
    return undefined;
  }
  return [
    VERSION,
    plays,
    newest!.played_at.getTime(),
    skips,
    tracks,
    albums,
    artists,
    // The genres job finds new ones all the time. The more there are, the less
    // a few of them change: this changes at 1, 4, 9, 16 and so on.
    Math.floor(Math.sqrt(genres)),
    zone.name,
    Math.floor(zone.toLocal(Date.now()) / DAY_MS),
    ...user.settings.blacklistedArtists,
  ].join("|");
}

const running = new Map<string, Promise<void>>();

/** Computes all reports of the user, at most once at the same time. */
function refresh(user: User, fingerprint: string) {
  const userId = user._id.toString();
  const started = running.get(userId) ?? build(user, fingerprint);
  running.set(userId, started);
  return started.finally(() => running.delete(userId));
}

async function build(user: User, fingerprint: string) {
  const start = Date.now();
  const history = await loadHistory(user);
  if (!history) {
    // All plays are of blacklisted artists.
    await deleteInsights(user._id.toString());
    return;
  }
  const genres = await getArtistGenres([
    ...new Set(history.plays.map((play) => play.artist)),
  ]);
  for (const name of INSIGHT_REPORTS) {
    // Let other requests pass between two long computations.
    await setImmediate();
    await InsightReportModel.updateOne(
      { owner: user._id, name },
      {
        $set: {
          fingerprint,
          computedAt: new Date(),
          data: BUILDERS[name](history, genres),
        },
      },
      // Missing values stay missing, and do not become null.
      { upsert: true, ignoreUndefined: true },
    );
  }
  logger.info(
    `[Insights] ${user.username}: ${history.plays.length} plays in ${Date.now() - start} ms`,
  );
}

export type ReportAnswer<Name extends InsightReportName> = Entities & {
  /** Missing if there are no plays, or until the first one is ready. */
  report?: Reports[Name];
  /** A newer report is on its way: ask again in a second. */
  updating: boolean;
};

/**
 * The last computed report. If plays changed since then, a new one is
 * computed in the background, and the answer says so.
 */
export async function getReport<Name extends InsightReportName>(
  user: User,
  name: Name,
): Promise<ReportAnswer<Name>> {
  const [stored, fingerprint] = await Promise.all([
    InsightReportModel.findOne({ owner: user._id, name }).lean(),
    getFingerprint(user),
  ]);
  if (!fingerprint) {
    return { updating: false, artists: {}, songs: {} };
  }
  const updating = stored?.fingerprint !== fingerprint;
  if (updating) {
    refresh(user, fingerprint).catch((e) =>
      logger.error(`[Insights] ${user.username}: could not compute`, e),
    );
  }
  // The app cannot show a report that an older version computed.
  if (!stored?.fingerprint.startsWith(`${VERSION}|`)) {
    return { updating, artists: {}, songs: {} };
  }
  const report = stored.data as Reports[Name];
  return { report, updating, ...(await getEntities(SHOWN[name](report))) };
}

/** Brings the reports of all users up to date. */
export async function refreshAll() {
  const users = await UserModel.find().lean<User[]>();
  let refreshed = 0;
  for (const user of users) {
    const fingerprint = await getFingerprint(user);
    const upToDate =
      !fingerprint ||
      (await InsightReportModel.countDocuments({
        owner: user._id,
        fingerprint,
      })) === INSIGHT_REPORTS.length;
    if (!upToDate) {
      await refresh(user, fingerprint);
      refreshed += 1;
    }
  }
  return `${refreshed} of ${users.length} users updated`;
}

export const deleteInsights = (userId: string) =>
  InsightReportModel.deleteMany({ owner: new Types.ObjectId(userId) });
