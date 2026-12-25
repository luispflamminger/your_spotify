import { Types } from "mongoose";

import {
  SmartPlaylistModel,
  SortingPlaylistModel,
  SortingSuggestionModel,
} from "../../database/Models";
import {
  LearningStatus,
  SortingMode,
  SortingPlaylist,
  SortingTarget,
} from "../../database/schemas/smartPlaylists";
import { YourSpotifyError } from "../../tools/errors/error";
import { logger } from "../../tools/logger";
import { addActivity } from "../activity";
import { familyOf, genreLabel } from "../genres/vocabulary";
import {
  getArtistNames,
  getPlaylistsWithItems,
  getTrackInfos,
  TrackInfo,
} from "../library/queries";
import { joinNames, plural } from "../library/text";
import { forgetContext, getContext, MusicContext, Song } from "./context";
import {
  buildProfiles,
  findPlaylists,
  learn,
  Learned,
  SongTest,
  testResult,
} from "./learning";
import { genresInName, PlaylistProfile } from "./profile";
import { explainFit } from "./reasons";
import { playlistsSettings } from "./settings";
import { addTracks, settle } from "./spotifyPlaylists";
import { summarise } from "./summary";

const THRESHOLDS = [
  0.3, 0.35, 0.4, 0.45, 0.5, 0.55, 0.6, 0.65, 0.7, 0.75, 0.8, 0.85, 0.9, 0.95,
];
/** Below this, more than every third suggestion is wrong. */
const MIN_PRECISION = 0.6;
/** Fewer suggestions in all tests say nothing. */
const MIN_SUGGESTED = 5;
/** Playlists without new songs for this long are finished. */
const FINISHED_AFTER_MS = 2 * 365 * 24 * 60 * 60 * 1000;
const MAX_TARGETS = 4;
const EXAMPLES = 5;
const LEARNED_FRESH_MS = 24 * 60 * 60 * 1000;

/** The learned model with the playlists as they are now. */
interface Sorter {
  context: MusicContext;
  learned: Learned;
  profiles: PlaylistProfile[];
}

const learnedByUser = new Map<string, { at: number; learned: Learned }>();

class SortingPlaylistNotFoundError extends YourSpotifyError {
  type = "NOT_FOUND" as const;
}

class CannotAutomateError extends YourSpotifyError {
  type = "CONFLICT" as const;
  code = "CANNOT_AUTOMATE";

  constructor() {
    super("The app cannot tell well enough what belongs into this playlist");
  }
}

type OwnPlaylist = MusicContext["playlists"][number];

/** The user's own playlists, without those that the app itself fills. */
async function getSortablePlaylists<T extends { id: string; own: boolean }>({
  userId,
  playlists,
}: {
  userId: string;
  playlists: T[];
}) {
  const made = new Set(
    await SmartPlaylistModel.distinct("spotifyId", { owner: userId }),
  );
  return playlists.filter((playlist) => playlist.own && !made.has(playlist.id));
}

const lastAddedAt = (playlist: OwnPlaylist) =>
  playlist.items.reduce<Date | undefined>(
    (last, { addedAt }) =>
      addedAt && (!last || addedAt > last) ? addedAt : last,
    undefined,
  );

function statusOf(
  profile: PlaylistProfile | undefined,
  accuracy: SortingPlaylist["accuracy"],
): LearningStatus {
  if (!profile) {
    return "few-songs";
  }
  const { suggested, right } = accuracy.find(
    (entry) => entry.threshold === 0.5,
  )!;
  return suggested >= MIN_SUGGESTED && right / suggested >= MIN_PRECISION
    ? "ready"
    : "mixed";
}

/** The user's choice, or a careful default. */
export function modeOf(
  playlist: SortingPlaylist,
  now = Date.now(),
): SortingMode {
  if (playlist.mode) {
    // A playlist that became too mixed must not fill itself any more.
    return playlist.mode === "auto" && playlist.status !== "ready"
      ? "suggest"
      : playlist.mode;
  }
  const isUsed =
    playlist.lastAddedAt !== undefined &&
    now - playlist.lastAddedAt.getTime() < FINISHED_AFTER_MS;
  return playlist.status === "ready" && isUsed ? "suggest" : "off";
}

function describePlaylist(
  context: MusicContext,
  playlist: OwnPlaylist,
  profile: PlaylistProfile | undefined,
  tests: SongTest[],
) {
  const accuracy = profile
    ? THRESHOLDS.map((threshold) => ({
        threshold,
        ...testResult(tests, threshold),
      }))
    : [];
  const members = tests
    .filter((test) => test.matches)
    .sort((a, b) => b.confidence - a.confidence)
    .map((test) => test.songId);
  const songs = playlist.items
    .map((item) => context.songs.get(item.id))
    .filter((song) => song !== undefined);
  return {
    status: statusOf(profile, accuracy),
    songs: songs.length,
    lastAddedAt: lastAddedAt(playlist),
    accuracy,
    ...summarise(context, songs),
    nameGenres: genresInName(playlist.name),
    typical: members.slice(0, EXAMPLES),
    // Short lists would show the same songs as typical and as unusual.
    unusual: members.length >= 2 * EXAMPLES ? members.slice(-EXAMPLES) : [],
  };
}

async function learnPlaylists(userId: string) {
  const context = await getContext(userId, { fresh: true });
  const playlists = await getSortablePlaylists(context);
  const profiles = buildProfiles(context.songs, playlists);
  const learned = await learn(context, profiles);
  learnedByUser.set(userId, { at: Date.now(), learned });

  const owner = new Types.ObjectId(userId);
  const learnedAt = new Date();
  for (const playlist of playlists) {
    await SortingPlaylistModel.updateOne(
      { owner, playlistId: playlist.id },
      {
        $set: {
          ...describePlaylist(
            context,
            playlist,
            profiles.find((profile) => profile.id === playlist.id),
            learned.tests.get(playlist.id) ?? [],
          ),
          learnedAt,
        },
      },
      { upsert: true },
    );
  }
  await SortingPlaylistModel.deleteMany({
    owner,
    playlistId: { $nin: playlists.map((playlist) => playlist.id) },
  });
  await updateInbox(userId, { context, learned, profiles });
  return { playlists: playlists.length, learned: profiles.length };
}

const updating = new Map<string, ReturnType<typeof learnPlaylists>>();

/**
 * Learns all playlists again, tests the result and updates the inbox: the
 * suggestions for new songs and for old liked songs in no playlist. Joins an
 * update that runs already.
 */
export function updateSorting(userId: string) {
  const started = updating.get(userId);
  if (started) {
    return started;
  }
  const update = learnPlaylists(userId).finally(() => updating.delete(userId));
  updating.set(userId, update);
  return update;
}

async function getSorter(userId: string): Promise<Sorter> {
  const context = await getContext(userId);
  const profiles = buildProfiles(
    context.songs,
    await getSortablePlaylists(context),
  );
  let cached = learnedByUser.get(userId);
  if (!cached || Date.now() - cached.at > LEARNED_FRESH_MS) {
    cached = { at: Date.now(), learned: await learn(context, profiles) };
    learnedByUser.set(userId, cached);
  }
  return { context, learned: cached.learned, profiles };
}

const getStoredPlaylists = (userId: string) =>
  SortingPlaylistModel.find({ owner: new Types.ObjectId(userId) }).lean();

/** The playlists that may get the song, best first. */
async function createTargetFinder(
  userId: string,
  { context, learned, profiles }: Sorter,
) {
  const [playlists, { suggestFrom }] = await Promise.all([
    getStoredPlaylists(userId),
    playlistsSettings.get(userId),
  ]);
  const modes = new Map(
    playlists.map((playlist) => [playlist.playlistId, modeOf(playlist)]),
  );
  const find = (song: Song): SortingTarget[] =>
    findPlaylists(context, learned, profiles, song)
      .filter(
        ({ profile, confidence }) =>
          confidence >= suggestFrom &&
          (modes.get(profile.id) ?? "off") !== "off",
      )
      .slice(0, MAX_TARGETS)
      .map(({ profile, confidence }) => ({
        playlistId: profile.id,
        confidence: Math.round(confidence * 1000) / 1000,
        reasons: explainFit(context, profile, song),
      }));
  return { find, modes };
}

/** Liked songs that are in none of the user's own playlists. */
function getUnsorted(context: MusicContext) {
  const sorted = new Set(
    context.playlists
      .filter((playlist) => playlist.own)
      .flatMap((playlist) => playlist.items)
      .map((item) => context.songs.get(item.id)?.key),
  );
  return [...context.songs.values()].filter(
    (song) => song.likedAt && !sorted.has(song.key),
  );
}

async function updateInbox(userId: string, sorter: Sorter) {
  const owner = new Types.ObjectId(userId);
  const { find } = await createTargetFinder(userId, sorter);
  const unsorted = getUnsorted(sorter.context);
  // The user sorted these songs or unliked them.
  await SortingSuggestionModel.deleteMany({
    owner,
    status: "open",
    trackId: { $nin: unsorted.map((song) => song.id) },
  });
  if (unsorted.length === 0) {
    return;
  }
  const decided = new Set(
    await SortingSuggestionModel.distinct("trackId", {
      owner,
      status: { $ne: "open" },
    }),
  );
  const updates = unsorted
    .filter((song) => !decided.has(song.id))
    .map((song) => {
      const targets = find(song);
      return {
        updateOne: {
          filter: { owner, trackId: song.id },
          update: {
            $set: {
              targets,
              confidence: targets[0]?.confidence ?? 0,
              likedAt: song.likedAt!,
            },
            $setOnInsert: {
              status: "open" as const,
              origin: "backlog" as const,
            },
          },
          upsert: true,
        },
      };
    });
  if (updates.length > 0) {
    await SortingSuggestionModel.bulkWrite(updates, { ordered: false });
  }
}

/**
 * Sorts songs that the user just liked: adds them to the automatic playlists
 * and puts the rest into the inbox. Songs that are known already are skipped,
 * because the library can announce a song twice.
 */
export async function sortNewLikes(userId: string, trackIds: string[]) {
  const owner = new Types.ObjectId(userId);
  const known = new Set(
    await SortingSuggestionModel.distinct("trackId", {
      owner,
      trackId: { $in: trackIds },
    }),
  );
  if (trackIds.every((id) => known.has(id))) {
    return;
  }
  // The new songs are not in the music that is in memory.
  forgetContext(userId);
  const sorter = await getSorter(userId);
  const [{ find, modes }, { addFrom }] = await Promise.all([
    createTargetFinder(userId, sorter),
    playlistsSettings.get(userId),
  ]);

  const additions = new Map<string, string[]>();
  for (const song of getUnsorted(sorter.context)) {
    if (!trackIds.includes(song.id) || known.has(song.id)) {
      continue;
    }
    const targets = find(song);
    await SortingSuggestionModel.updateOne(
      { owner, trackId: song.id },
      {
        $setOnInsert: {
          targets,
          confidence: targets[0]?.confidence ?? 0,
          status: "open",
          origin: "new",
          likedAt: song.likedAt!,
        },
      },
      { upsert: true },
    );
    for (const { playlistId, confidence } of targets) {
      if (modes.get(playlistId) === "auto" && confidence >= addFrom) {
        additions.set(playlistId, [
          ...(additions.get(playlistId) ?? []),
          song.id,
        ]);
      }
    }
  }
  if (additions.size > 0) {
    await addToPlaylists(userId, additions, "sorted");
  }
}

export interface SortingResult {
  playlistId: string;
  added: string[];
  /** The songs were in the playlist already. */
  unchanged: string[];
  failed: string[];
  error?: string;
  /** The entry in the activity feed, which can undo the change. */
  activityId?: string;
}

/**
 * Adds songs to playlists. One failed playlist does not stop the others. A
 * song leaves the inbox when all its playlists worked.
 */
async function addToPlaylists(
  userId: string,
  additions: Map<string, string[]>,
  event: "sorted" | "accepted",
): Promise<SortingResult[]> {
  const context = await getContext(userId);
  const results: SortingResult[] = [];
  for (const [playlistId, trackIds] of additions) {
    const change = await settle(
      addTracks(userId, playlistId, trackIds),
      trackIds,
    );
    const { changed, unchanged, failed, error } = change;
    const result: SortingResult = {
      playlistId,
      added: changed,
      unchanged,
      failed,
      error,
    };
    results.push(result);
    if (changed.length > 0) {
      const name =
        context.playlists.find((playlist) => playlist.id === playlistId)
          ?.name ?? "a playlist";
      result.activityId = await addActivity(userId, {
        kind: `playlists.${event}`,
        title: `Added ${plural(changed.length, "liked song")} to “${name}”`,
        detail: joinNames(
          changed.flatMap((id) => context.songs.get(id)?.name ?? []),
          3,
        ),
        link: "/playlists/inbox",
        undo: { type: "added", playlistId, trackIds: changed },
      });
    }
  }
  const failed = new Set(results.flatMap((result) => result.failed));
  const done = results
    .flatMap((result) => [...result.added, ...result.unchanged])
    .filter((id) => !failed.has(id));
  await SortingSuggestionModel.updateMany(
    { owner: new Types.ObjectId(userId), trackId: { $in: done } },
    { $set: { status: "done", decidedAt: new Date() } },
  );
  forgetContext(userId);
  return results;
}

/** Adds songs of the inbox to the playlists that the user chose. */
export async function acceptSuggestions(
  userId: string,
  items: { trackId: string; playlistIds: string[] }[],
) {
  const own = new Set(
    (await getStoredPlaylists(userId)).map((entry) => entry.playlistId),
  );
  const additions = new Map<string, string[]>();
  for (const { trackId, playlistIds } of items) {
    for (const playlistId of playlistIds) {
      if (!own.has(playlistId)) {
        throw new SortingPlaylistNotFoundError("Unknown playlist");
      }
      additions.set(playlistId, [
        ...(additions.get(playlistId) ?? []),
        trackId,
      ]);
    }
  }
  return addToPlaylists(userId, additions, "accepted");
}

/** The user does not want these songs in the inbox. */
export async function dismissSuggestions(userId: string, trackIds: string[]) {
  await SortingSuggestionModel.updateMany(
    {
      owner: new Types.ObjectId(userId),
      trackId: { $in: trackIds },
      status: "open",
    },
    { $set: { status: "dismissed", decidedAt: new Date() } },
  );
}

/** Brings songs back into the inbox after a mistake. */
export async function reopenSuggestions(userId: string, trackIds: string[]) {
  await SortingSuggestionModel.updateMany(
    { owner: new Types.ObjectId(userId), trackId: { $in: trackIds } },
    { $set: { status: "open" }, $unset: { decidedAt: 1 } },
  );
}

export interface InboxItem {
  track: TrackInfo;
  likedAt: Date;
  origin: "new" | "backlog";
  targets: SortingTarget[];
}

/**
 * The songs to sort, those with the surest suggestion first. `matched` leaves
 * out or selects the songs for which no playlist fits.
 */
export async function getInbox(
  userId: string,
  {
    matched,
    offset,
    limit,
  }: { matched: boolean; offset: number; limit: number },
) {
  const open = { owner: new Types.ObjectId(userId), status: "open" } as const;
  const withTarget = { ...open, "targets.0": { $exists: true } };
  const withoutTarget = { ...open, "targets.0": { $exists: false } };
  const [suggestions, matchedCount, unmatchedCount, newCount] =
    await Promise.all([
      SortingSuggestionModel.find(matched ? withTarget : withoutTarget)
        // "new" is after "backlog" in the alphabet.
        .sort({ origin: -1, confidence: -1, likedAt: -1, _id: 1 })
        .skip(offset)
        .limit(limit)
        .lean(),
      SortingSuggestionModel.countDocuments(withTarget),
      SortingSuggestionModel.countDocuments(withoutTarget),
      SortingSuggestionModel.countDocuments({ ...withTarget, origin: "new" }),
    ]);
  const tracks = await getTrackInfos(suggestions.map((entry) => entry.trackId));
  const items = suggestions.flatMap((entry): InboxItem[] => {
    const track = tracks.get(entry.trackId);
    const { likedAt, origin, targets } = entry;
    return track ? [{ track, likedAt, origin, targets }] : [];
  });
  return {
    items,
    counts: { matched: matchedCount, unmatched: unmatchedCount, new: newCount },
  };
}

export async function setSortingMode(
  userId: string,
  playlistId: string,
  mode: SortingMode,
) {
  const filter = { owner: new Types.ObjectId(userId), playlistId };
  const playlist = await SortingPlaylistModel.findOne(filter).lean();
  if (!playlist) {
    throw new SortingPlaylistNotFoundError("Unknown playlist");
  }
  if (mode === "auto" && playlist.status !== "ready") {
    throw new CannotAutomateError();
  }
  await SortingPlaylistModel.updateOne(filter, { $set: { mode } });
  await refreshInbox(userId);
}

/** After a change of the settings. Learning again is not needed. */
export async function refreshInbox(userId: string) {
  await updateInbox(userId, await getSorter(userId));
}

/** Removes what is in memory about a deleted user. */
export function forgetUser(userId: string) {
  learnedByUser.delete(userId);
  forgetContext(userId);
}

/** Learns again in the background. */
export function startSortingUpdate(userId: string) {
  updateSorting(userId).catch((e) =>
    logger.error("Could not learn the playlists", e),
  );
}

/** All playlists of the user with what the app learned about them. */
export async function getSortingOverview(userId: string) {
  const [stored, settings, library] = await Promise.all([
    getStoredPlaylists(userId),
    playlistsSettings.get(userId),
    getPlaylistsWithItems(userId),
  ]);
  const known = new Map(library.map((playlist) => [playlist.id, playlist]));
  const artists = await getArtistNames(
    stored.flatMap((entry) => entry.artists.map((artist) => artist.artistId)),
  );
  return {
    settings,
    updating: updating.has(userId),
    /** How many playlists the app can learn. */
    learnable: (await getSortablePlaylists({ userId, playlists: library }))
      .length,
    playlists: stored.flatMap((entry) => {
      const playlist = known.get(entry.playlistId);
      return playlist
        ? [
            {
              id: playlist.id,
              name: playlist.name,
              image: playlist.image,
              status: entry.status,
              mode: modeOf(entry),
              songs: entry.songs,
              lastAddedAt: entry.lastAddedAt,
              accuracy: entry.accuracy,
              genres: entry.genres.map(({ genre, share }) => ({
                genre,
                label: genreLabel(genre),
                family: familyOf(genre),
                share,
              })),
              artists: entry.artists.flatMap(({ artistId, songs }) => {
                const artist = artists.get(artistId);
                return artist ? [{ ...artist, songs }] : [];
              }),
              years: entry.years,
              nameGenres: entry.nameGenres.map(genreLabel),
              learnedAt: entry.learnedAt,
            },
          ]
        : [];
    }),
  };
}

/** The songs that fit best and worst into a playlist. */
export async function getSortingExamples(userId: string, playlistId: string) {
  const playlist = await SortingPlaylistModel.findOne({
    owner: new Types.ObjectId(userId),
    playlistId,
  }).lean();
  if (!playlist) {
    throw new SortingPlaylistNotFoundError("Unknown playlist");
  }
  const infos = await getTrackInfos([...playlist.typical, ...playlist.unusual]);
  const toInfos = (ids: string[]) => ids.flatMap((id) => infos.get(id) ?? []);
  return {
    typical: toInfos(playlist.typical),
    unusual: toInfos(playlist.unusual),
  };
}
