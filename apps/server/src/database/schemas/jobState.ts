import { Schema } from "mongoose";

export interface JobState {
  name: string;
  status: "idle" | "running" | "failed";
  lastStartedAt?: Date;
  lastFinishedAt?: Date;
  /** Short result of the last run, for the settings page. */
  lastResult?: string;
  lastError?: string;
}

export const JobStateSchema = new Schema<JobState>({
  name: { type: String, required: true, unique: true },
  status: {
    type: String,
    enum: ["idle", "running", "failed"],
    default: "idle",
  },
  lastStartedAt: Date,
  lastFinishedAt: Date,
  lastResult: String,
  lastError: String,
});
