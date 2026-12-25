import { Schema, Types } from "mongoose";

/** A finished recap. It can be deleted at any time and is made again. */
export interface StoredRecap {
  owner: Types.ObjectId;
  /** "2024", "2024-07", "all", or "periods" for the list of all recaps. */
  period: string;
  /** The recap is outdated if this differs, see features/recap/index.ts. */
  version: string;
  json: string;
  builtAt: Date;
}

export const RecapSchema = new Schema<StoredRecap>({
  owner: { type: Schema.Types.ObjectId, ref: "User", required: true },
  period: { type: String, required: true },
  version: { type: String, required: true },
  json: { type: String, required: true },
  builtAt: { type: Date, required: true },
});

RecapSchema.index({ owner: 1, period: 1 }, { unique: true });
