import { Progress as JobState } from "../../services/apis/progress";
import {
  formatCount,
  formatRelative,
  formatTimeLeft,
  Progress,
} from "../../ui";

import s from "./index.module.css";

/** For example "about 20 min left" or "goes on in 12 minutes". */
function describeTime({ done, running, secondsLeft, nextRunAt }: JobState) {
  if (running) {
    return secondsLeft === undefined ? undefined : formatTimeLeft(secondsLeft);
  }
  const verb = done > 0 ? "goes on" : "starts";
  const when = nextRunAt ? formatRelative(nextRunAt) : "just now";
  return `${verb} ${when === "just now" ? "in a moment" : when}`;
}

/** How far a job is that fills the page. Nothing when it is done. */
export function JobProgress({
  progress,
  unit,
}: {
  progress: JobState;
  /** What the job works on, for example "artists". */
  unit: string;
}) {
  const { done, total } = progress;
  return (
    done < total && (
      <div className={s.progress}>
        <Progress
          label={`${formatCount(done)} of ${formatCount(total)} ${unit}`}
          value={done / total}
          detail={describeTime(progress)}
        />
      </div>
    )
  );
}

/** The same for work that is done in a few steps or seconds. */
export function StepProgress(props: {
  label: string;
  /** From 0 to 1. Without a value, the end is not known. */
  value?: number;
  detail?: string;
}) {
  return (
    <div className={s.progress}>
      <Progress {...props} />
    </div>
  );
}
