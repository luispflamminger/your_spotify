import { Schema, Types } from "mongoose";

/**
 * One entry of the activity feed: something that the app did or found for
 * the user, for example "Followed 3 artists" or "New concert in Berlin".
 */
export interface Activity {
  _id: Types.ObjectId;
  owner: Types.ObjectId;
  /** `<feature>.<event>`, for example "library.artists-followed". */
  kind: string;
  title: string;
  detail?: string;
  image?: string;
  /** Page of the app that shows more, for example "/library". */
  link?: string;
  /**
   * How to reverse the action. The feature named by the first part of `kind`
   * registers a handler for it, see features/activity.ts.
   */
  undo?: Record<string, unknown>;
  undoneAt?: Date;
  readAt?: Date;
  createdAt: Date;
  /** Prevents a second entry for the same event. */
  dedupeKey?: string;
}

export const ActivitySchema = new Schema<Activity>(
  {
    owner: { type: Schema.Types.ObjectId, ref: "User", required: true },
    kind: { type: String, required: true },
    title: { type: String, required: true },
    detail: String,
    image: String,
    link: String,
    undo: Schema.Types.Mixed,
    undoneAt: Date,
    readAt: Date,
    dedupeKey: String,
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

ActivitySchema.index({ owner: 1, createdAt: -1 });
ActivitySchema.index(
  { owner: 1, dedupeKey: 1 },
  { unique: true, partialFilterExpression: { dedupeKey: { $exists: true } } },
);
