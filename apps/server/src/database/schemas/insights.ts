import { Schema, Types } from "mongoose";

export const INSIGHT_REPORTS = [
  "life",
  "rhythm",
  "places",
  "discovery",
  "records",
] as const;
export type InsightReportName = (typeof INSIGHT_REPORTS)[number];

/**
 * A computed page of the Insights. It can be deleted at any time: the job
 * makes it again from the plays.
 */
export interface InsightReport {
  owner: Types.ObjectId;
  name: InsightReportName;
  /** Says for which plays it was computed, see features/insights/reports.ts. */
  fingerprint: string;
  computedAt: Date;
  data: unknown;
}

export const InsightReportSchema = new Schema<InsightReport>(
  {
    owner: { type: Schema.Types.ObjectId, ref: "User", required: true },
    name: { type: String, enum: INSIGHT_REPORTS, required: true },
    fingerprint: { type: String, required: true },
    computedAt: { type: Date, required: true },
    data: { type: Schema.Types.Mixed, required: true },
  },
  // An empty list is a valid part of a report.
  { minimize: false },
);

InsightReportSchema.index({ owner: 1, name: 1 }, { unique: true });
