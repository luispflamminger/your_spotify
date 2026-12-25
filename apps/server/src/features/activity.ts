import { Types } from "mongoose";

import { ActivityModel } from "../database/Models";
import { Activity } from "../database/schemas/activity";
import { YourSpotifyError } from "../tools/errors/error";

type NewActivity = Pick<
  Activity,
  "kind" | "title" | "detail" | "image" | "link" | "undo" | "dedupeKey"
>;

type UndoHandler = (
  userId: string,
  undo: Record<string, unknown>,
) => Promise<void>;

const undoHandlers = new Map<string, UndoHandler>();

/** Registers how to reverse the actions of a feature, for example "library". */
export function registerUndoHandler(feature: string, handler: UndoHandler) {
  undoHandlers.set(feature, handler);
}

/**
 * Adds an entry to the user's activity feed and returns its ID. Returns
 * undefined and does nothing if an entry with the same `dedupeKey` exists.
 */
export async function addActivity(
  userId: string,
  activity: NewActivity,
): Promise<string | undefined> {
  if (!activity.dedupeKey) {
    const { _id } = await ActivityModel.create({ owner: userId, ...activity });
    return _id.toString();
  }
  const { upsertedId } = await ActivityModel.updateOne(
    { owner: userId, dedupeKey: activity.dedupeKey },
    { $setOnInsert: activity },
    { upsert: true },
  );
  return upsertedId?.toString();
}

export async function getActivities(
  userId: string,
  { limit, before, kind }: { limit: number; before?: Date; kind?: string },
) {
  const [items, unread] = await Promise.all([
    ActivityModel.find({
      owner: userId,
      ...(before ? { createdAt: { $lt: before } } : {}),
      ...(kind
        ? { kind: { $regex: `^${kind.replace(/[^\w-]/g, "")}\\.` } }
        : {}),
    })
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean(),
    ActivityModel.countDocuments({ owner: userId, readAt: null }),
  ]);
  return {
    items: items.map(({ undo, ...item }) => ({
      ...item,
      canUndo: Boolean(undo) && !item.undoneAt,
    })),
    unread,
  };
}

export async function markActivitiesRead(userId: string) {
  await ActivityModel.updateMany(
    { owner: userId, readAt: null },
    { $set: { readAt: new Date() } },
  );
}

class UndoError extends YourSpotifyError {
  type = "CONFLICT" as const;
}

export async function undoActivity(userId: string, id: string) {
  const _id = new Types.ObjectId(id);
  // Claim the entry first, so that two requests cannot undo it twice.
  const activity = await ActivityModel.findOneAndUpdate(
    { _id, owner: userId, undo: { $exists: true }, undoneAt: null },
    { $set: { undoneAt: new Date() } },
  ).lean();
  const handler = activity && undoHandlers.get(activity.kind.split(".")[0]!);
  if (!activity?.undo || !handler) {
    throw new UndoError("This action cannot be undone");
  }
  try {
    await handler(userId, activity.undo);
  } catch (e) {
    await ActivityModel.updateOne({ _id }, { $unset: { undoneAt: 1 } });
    throw e;
  }
}
