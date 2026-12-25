import { Schema, Types } from "mongoose";

/**
 * A play of less than 30 seconds from the extended streaming history. These
 * are not plays in the statistics, so they have their own collection.
 */
export interface Skip {
  owner: Types.ObjectId;
  /** Track ID. */
  id: string;
  primaryArtistId: string;
  played_at: Date;
  msPlayed: number;
  /** Spotify's reason why the play ended, for example "fwdbtn". */
  reasonEnd?: string;
}

export const SkipSchema = new Schema<Skip>({
  owner: { type: Schema.Types.ObjectId, ref: "User", required: true },
  id: { type: String, required: true },
  primaryArtistId: { type: String, required: true },
  played_at: { type: Date, required: true },
  msPlayed: { type: Number, required: true },
  reasonEnd: String,
});

SkipSchema.index({ owner: 1, id: 1, played_at: 1 }, { unique: true });
SkipSchema.index({ primaryArtistId: 1 });
