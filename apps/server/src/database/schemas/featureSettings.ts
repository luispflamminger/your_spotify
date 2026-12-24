import { Schema, Types } from "mongoose";

/** The settings of one feature for one user. See features/settings.ts. */
export interface FeatureSettings {
  owner: Types.ObjectId;
  feature: string;
  value: Record<string, unknown>;
}

export const FeatureSettingsSchema = new Schema<FeatureSettings>({
  owner: { type: Schema.Types.ObjectId, ref: "User", required: true },
  feature: { type: String, required: true },
  value: { type: Schema.Types.Mixed, default: {} },
});

FeatureSettingsSchema.index({ owner: 1, feature: 1 }, { unique: true });
