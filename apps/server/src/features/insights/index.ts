import { registerJob } from "../../jobs/scheduler";
import { refreshAll } from "./reports";

export { getDay, getOnThisDay } from "./days";
export { getGenreStory } from "./genre";
export { deleteInsights, getReport } from "./reports";

const TEN_MINUTES_MS = 10 * 60 * 1000;

export function registerInsightsJobs() {
  registerJob({
    name: "insights.refresh",
    description: "Computes the Insights again after new plays",
    everyMs: TEN_MINUTES_MS,
    run: refreshAll,
  });
}
