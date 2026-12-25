import { Types } from "mongoose";
import { z } from "zod";

import {
  ActivityModel,
  LibraryBacklogModel,
  LibraryDismissalModel,
  LibraryItemModel,
  LibraryStateModel,
} from "../../database/Models";
import { LIBRARY_KINDS, LibraryKind } from "../../database/schemas/library";
import { isLocalId } from "../../spotify/localIds";
import {
  HttpError,
  NetworkError,
  ReadOnlyError,
} from "../../tools/apis/queueHttpClient";
import { MAX_LIBRARY_URIS, SpotifyAPI } from "../../tools/apis/spotifyApi";
import { YourSpotifyError } from "../../tools/errors/error";
import { logger } from "../../tools/logger";
import { chunk, uniqBy } from "../../tools/misc";
import { SpotifyConnectionError } from "../../tools/oauth/connection";
import {
  addActivity,
  getUndoData,
  registerUndoHandler,
  removeActivity,
  updateActivity,
} from "../activity";
import { isPermissionError } from "./permissions";

export interface LibraryEntry {
  kind: LibraryKind;
  id: string;
  name: string;
  image?: string;
}

export interface LibraryChange {
  add?: LibraryEntry[];
  remove?: LibraryEntry[];
}

/** Why a part of a change did not happen. */
export type ChangeError =
  | "permission"
  | "connection"
  | "rate-limit"
  | "read-only"
  | "unavailable";

export interface ChangeResult {
  /** Entries that this change added or removed. */
  changed: LibraryEntry[];
  /** Entries that were in the wanted state already. */
  unchanged: LibraryEntry[];
  failed: LibraryEntry[];
  error?: ChangeError;
  /** The entry in the activity feed, which can undo the change. */
  activityId?: string;
}

const REQUEST_CONFIG = { waitForQuota: false } as const;
/** The clocks of Spotify and of this server can differ. */
const CLOCK_TOLERANCE_MS = 5 * 60 * 1000;
const MAX_NAMES_IN_DETAIL = 5;

const uriOf = ({ kind, id }: Pick<LibraryEntry, "kind" | "id">) =>
  `spotify:${kind}:${id}`;

const pendingChanges = new Map<string, Promise<unknown>>();

/** Runs the changes of one user one after the other. */
function inOrder<T>(userId: string, work: () => Promise<T>) {
  const previous = pendingChanges.get(userId) ?? Promise.resolve();
  const next = previous.then(work, work);
  pendingChanges.set(userId, next);
  const forget = () => {
    if (pendingChanges.get(userId) === next) {
      pendingChanges.delete(userId);
    }
  };
  next.then(forget, forget);
  return next;
}

function toChangeError(e: unknown): ChangeError {
  if (e instanceof ReadOnlyError) {
    return "read-only";
  }
  if (e instanceof SpotifyConnectionError) {
    return "connection";
  }
  if (e instanceof HttpError && e.status === 429) {
    return "rate-limit";
  }
  return isPermissionError(e) ? "permission" : "unavailable";
}

/** Updates the local copy, so that pages show the change without a sync. */
async function storeChange(
  userId: string,
  entries: LibraryEntry[],
  add: boolean,
  announced: boolean,
) {
  if (entries.length === 0) {
    return;
  }
  const now = new Date();
  await LibraryItemModel.bulkWrite(
    entries.map(({ kind, id }) => ({
      updateOne: {
        filter: { owner: new Types.ObjectId(userId), kind, id },
        update: add
          ? {
              $set: {
                addedAt: now,
                firstSeenAt: now,
                announced: announced || kind !== "track",
              },
              $unset: { removedAt: 1 },
            }
          : { $set: { removedAt: now } },
        upsert: add,
      },
    })),
    { ordered: false },
  );
}

/** Entries whose state at Spotify is not in the local copy yet. */
async function findOutdated(
  userId: string,
  entries: LibraryEntry[],
  present: boolean,
) {
  const items = await LibraryItemModel.find(
    {
      owner: new Types.ObjectId(userId),
      id: { $in: entries.map(({ id }) => id) },
      removedAt: null,
    },
    { kind: 1, id: 1 },
  ).lean();
  const stored = new Set(items.map(uriOf));
  return entries.filter((entry) => stored.has(uriOf(entry)) !== present);
}

interface WriteOptions {
  announced?: boolean;
  /** Called before each request. If it fails, the request is not sent. */
  onRequest?: (
    changed: LibraryEntry[],
    pending: LibraryEntry[],
  ) => Promise<void>;
}

/**
 * Adds or removes entries at Spotify and records exactly what changed. Stops
 * at the first error, because the next requests would most likely fail too.
 */
async function write(
  userId: string,
  allEntries: LibraryEntry[],
  add: boolean,
  { announced = false, onRequest }: WriteOptions = {},
): Promise<ChangeResult> {
  const api = new SpotifyAPI(userId);
  const entries = uniqBy(allEntries, uriOf);
  const result: ChangeResult = {
    changed: [],
    unchanged: [],
    failed: entries.filter((entry) => isLocalId(entry.id)),
  };
  if (result.failed.length > 0) {
    result.error = "unavailable";
  }
  const parts = chunk(
    entries.filter((entry) => !isLocalId(entry.id)),
    MAX_LIBRARY_URIS,
  );
  for (const [i, part] of parts.entries()) {
    let open = part;
    let sent = false;
    try {
      // The local copy can be out of date. Undo must not remove what the user
      // added before, so ask which entries need a change.
      const present = await api.findInLibrary(part.map(uriOf), REQUEST_CONFIG);
      const isDone = (entry: LibraryEntry) => present.has(uriOf(entry)) === add;
      result.unchanged.push(...part.filter(isDone));
      open = part.filter((entry) => !isDone(entry));
      if (open.length === 0) {
        continue;
      }
      await onRequest?.(result.changed, open);
      sent = true;
      await (add
        ? api.addToLibrary(open.map(uriOf), REQUEST_CONFIG)
        : api.removeFromLibrary(open.map(uriOf), REQUEST_CONFIG));
    } catch (e) {
      logger.warn("Could not change the Spotify library", e);
      result.error = toChangeError(e);
      const changed = sent
        ? await findChangedAfterError(api, open, add, e)
        : [];
      result.changed.push(...changed);
      await storeChange(userId, changed, add, announced);
      result.failed.push(
        ...open.filter((entry) => !changed.includes(entry)),
        ...parts.slice(i + 1).flat(),
      );
      if (result.error === "permission") {
        await LibraryStateModel.updateOne(
          { owner: new Types.ObjectId(userId) },
          { $set: { permissionDeniedAt: new Date() } },
          { upsert: true },
        );
      }
      break;
    }
    result.changed.push(...open);
    await storeChange(userId, open, add, announced);
  }
  await storeChange(
    userId,
    await findOutdated(userId, result.unchanged, add),
    add,
    announced,
  );
  return result;
}

/** A request can succeed at Spotify although its answer got lost. */
async function findChangedAfterError(
  api: SpotifyAPI,
  entries: LibraryEntry[],
  add: boolean,
  e: unknown,
) {
  const unclear =
    e instanceof NetworkError || (e instanceof HttpError && e.status >= 500);
  if (!unclear) {
    return [];
  }
  try {
    const present = await api.findInLibrary(entries.map(uriOf), REQUEST_CONFIG);
    return entries.filter((entry) => present.has(uriOf(entry)) === add);
  } catch (checkError) {
    logger.warn("Could not check the change of the library", checkError);
    return [];
  }
}

const refSchema = z.object({ kind: z.enum(LIBRARY_KINDS), id: z.string() });

const undoSchema = z.object({
  /** End of the change. */
  at: z.coerce.date(),
  added: z.array(refSchema),
  /** In the order in which the user added them. */
  removed: z.array(refSchema),
  /**
   * Added by the last request. Nobody knows if it arrived when the server
   * stopped before the answer. Empty after a complete change.
   */
  pending: z.array(refSchema).default([]),
  /** A rule made the change without asking. */
  automatic: z.boolean().optional(),
  /** The suggestions that the user accepted. MongoDB stores "none" as null. */
  suggestions: z
    .object({ rule: z.string(), keys: z.array(z.string()) })
    .nullish(),
});

type UndoData = z.infer<typeof undoSchema>;

/** Number of entries that rules changed without asking since then. */
export async function countAutomaticChanges(userId: string, since: Date) {
  const activities = await ActivityModel.find(
    {
      owner: new Types.ObjectId(userId),
      createdAt: { $gte: since },
      "undo.automatic": true,
    },
    { "undo.added": 1, "undo.removed": 1 },
  ).lean<{ undo: Pick<UndoData, "added" | "removed"> }[]>();
  return activities.reduce(
    (sum, { undo }) => sum + undo.added.length + undo.removed.length,
    0,
  );
}

export interface ChangeDescription {
  /** Second part of the kind of the activity, for example "followed". */
  event: string;
  /** For example "Followed 3 artists". */
  title: (changed: LibraryEntry[]) => string;
  /** Page of the app that shows more. */
  link: string;
  /** A rule makes the change without asking. */
  automatic?: boolean;
  /** The suggestions behind the change. Undo dismisses them. */
  suggestions?: (changed: LibraryEntry[]) => UndoData["suggestions"];
}

const describeNames = (entries: LibraryEntry[]) => {
  const names = entries.slice(0, MAX_NAMES_IN_DETAIL).map(({ name }) => name);
  const others = entries.length - names.length;
  return others > 0
    ? `${names.join(", ")} and ${others} more`
    : names.join(", ");
};

/** Sorts entries by the date on which the user added them. */
async function sortByAddedAt(userId: string, entries: LibraryEntry[]) {
  const items = await LibraryItemModel.find(
    {
      owner: new Types.ObjectId(userId),
      id: { $in: entries.map((entry) => entry.id) },
    },
    { kind: 1, id: 1, addedAt: 1 },
  ).lean();
  const addedAt = new Map(
    items.map((item) => [uriOf(item), item.addedAt?.getTime() ?? 0]),
  );
  return entries.toSorted(
    (a, b) => (addedAt.get(uriOf(a)) ?? 0) - (addedAt.get(uriOf(b)) ?? 0),
  );
}

const toRef = ({ kind, id }: LibraryEntry) => ({ kind, id });

/**
 * Keeps the entry of a change in the activity feed. It is stored before each
 * request, so that the change can be undone even if the server stops before
 * the end.
 */
function createChangeRecord(userId: string, description: ChangeDescription) {
  let activityId: string | undefined;
  return {
    async save(
      added: LibraryEntry[],
      removed: LibraryEntry[],
      pending: LibraryEntry[] = [],
    ) {
      const changed = [...added, ...removed];
      const undo: UndoData = {
        at: new Date(),
        added: added.map(toRef),
        removed: (await sortByAddedAt(userId, removed)).map(toRef),
        pending: pending.map(toRef),
        automatic: description.automatic ?? false,
        suggestions: description.suggestions?.(changed),
      };
      const activity = {
        kind: `library.${description.event}`,
        title: description.title(changed),
        detail: describeNames(changed),
        image: changed.find((entry) => entry.image)?.image,
        link: description.link,
        undo: { ...undo },
      };
      if (activityId) {
        await updateActivity(activityId, activity);
      } else {
        activityId = await addActivity(userId, activity);
      }
      return activityId;
    },
    async remove() {
      if (activityId) {
        await removeActivity(activityId);
      }
    },
  };
}

/**
 * The only way in which this app changes liked songs, saved albums and
 * followed artists. Adds an entry with undo to the activity feed for the
 * part that succeeded.
 */
export function changeLibrary(
  userId: string,
  { add = [], remove = [] }: LibraryChange,
  description: ChangeDescription,
): Promise<ChangeResult> {
  return inOrder(userId, async () => {
    const record = createChangeRecord(userId, description);
    const added = await write(userId, add, true, {
      onRequest: async (changed, pending) => {
        await record.save([...changed, ...pending], [], pending);
      },
    });
    // A replacement must be there before the old entry goes away.
    const removed: ChangeResult = added.error
      ? { changed: [], unchanged: [], failed: remove }
      : await write(userId, remove, false, {
          onRequest: async (changed, pending) => {
            await record.save(added.changed, [...changed, ...pending]);
          },
        });
    const changed = [...added.changed, ...removed.changed];
    let activityId: string | undefined;
    if (changed.length > 0) {
      activityId = await record.save(added.changed, removed.changed);
    } else {
      await record.remove();
    }
    return {
      changed,
      unchanged: [...added.unchanged, ...removed.unchanged],
      failed: [...added.failed, ...removed.failed],
      error: added.error ?? removed.error,
      activityId,
    };
  });
}

/** The user removed the entry after the change and then added it again. */
async function findAddedAgain(
  userId: string,
  { at, added, pending }: UndoData,
) {
  const items = await LibraryItemModel.find({
    owner: new Types.ObjectId(userId),
    id: { $in: added.map(({ id }) => id) },
    removedAt: null,
    $or: [
      // The local copy did not know pending entries at the time of the change.
      { firstSeenAt: { $gt: at }, id: { $nin: pending.map(({ id }) => id) } },
      { addedAt: { $gt: new Date(at.getTime() + CLOCK_TOLERANCE_MS) } },
    ],
  }).lean();
  return new Set(items.map(uriOf));
}

export async function dismissSuggestions(
  userId: string,
  rule: string,
  keys: string[],
) {
  if (keys.length === 0) {
    return;
  }
  const owner = new Types.ObjectId(userId);
  await LibraryDismissalModel.bulkWrite(
    keys.map((key) => ({
      updateOne: {
        filter: { owner, rule, key },
        update: { $setOnInsert: { createdAt: new Date() } },
        upsert: true,
      },
    })),
    { ordered: false },
  );
}

/**
 * Leaves suggestions to the user in all rules that are automatic. Such rules
 * have a backlog already. `keys` can also be IDs.
 */
const keepForReview = (userId: string, keys: string[]) =>
  LibraryBacklogModel.updateMany(
    { owner: new Types.ObjectId(userId) },
    { $addToSet: { keys: { $each: keys } } },
  );

/**
 * Reverses `dismissSuggestions`. With `ids`, also forgets that the user
 * removed these entries from the library, which hides suggestions too.
 */
export async function restoreSuggestions(
  userId: string,
  rule: string,
  keys: string[],
  ids: string[] = [],
) {
  const owner = new Types.ObjectId(userId);
  // First, so that no automatic rule applies them in between. A removed entry
  // can also be a suggestion of other rules.
  await keepForReview(userId, [...keys, ...ids]);
  await LibraryDismissalModel.deleteMany({ owner, rule, key: { $in: keys } });
  await LibraryItemModel.deleteMany({
    owner,
    id: { $in: ids },
    removedAt: { $type: "date" },
  });
}

class IncompleteUndoError extends YourSpotifyError {
  code = "INCOMPLETE_UNDO";

  constructor(public reason: ChangeError) {
    super(`Could not undo the complete change: ${reason}`);
  }
}

/** Restores the library as it was before the change. */
async function undoChange(
  userId: string,
  _data: Record<string, unknown>,
  activityId: string,
) {
  const toEntry = (ref: { kind: LibraryKind; id: string }) => ({
    ...ref,
    name: "",
  });
  await inOrder(userId, async () => {
    // Read it here: the change itself could still run until now.
    const data = await getUndoData(activityId);
    if (!data) {
      return;
    }
    const undo = undoSchema.parse(data);
    const restored = await write(userId, undo.removed.map(toEntry), true, {
      announced: true,
    });
    const addedAgain = await findAddedAgain(userId, undo);
    const removed = await write(
      userId,
      undo.added.filter((ref) => !addedAgain.has(uriOf(ref))).map(toEntry),
      false,
    );
    const error = restored.error ?? removed.error;
    if (error) {
      // The activity stays open, and a second try does only the rest.
      throw new IncompleteUndoError(error);
    }
    if (undo.suggestions) {
      const { rule, keys } = undo.suggestions;
      await dismissSuggestions(userId, rule, keys);
    }
  });
}

registerUndoHandler("library", undoChange);
