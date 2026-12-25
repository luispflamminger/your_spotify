import { ReactNode } from "react";

import { InsightAnswer, Reports } from "../../services/apis/insights";
import { EmptyState, ErrorState, LinkButton, Skeleton } from "../../ui";
import { useReport } from "./useReport";

import s from "./index.module.css";

/** The one thing that a view says, before all charts. */
export function Finding({ children }: { children: ReactNode }) {
  return <p className={s.finding}>{children}</p>;
}

export function ViewSkeleton() {
  return (
    <div className={s.skeleton} role="status" aria-label="Loading">
      <Skeleton width="70%" height={34} />
      <Skeleton width="45%" height={34} />
      <Skeleton height={380} />
    </div>
  );
}

type Ready<Name extends keyof Reports> = InsightAnswer<Reports[Name]> & {
  report: Reports[Name];
};

/** Loads a report and shows the state until it is there. */
export function ReportView<Name extends keyof Reports>({
  name,
  children,
}: {
  name: Name;
  children: (answer: Ready<Name>) => ReactNode;
}) {
  const { data, error, refetch } = useReport(name);
  if (error && !data) {
    return <ErrorState what="this insight" onRetry={refetch} />;
  }
  if (!data || (!data.report && data.updating)) {
    return <ViewSkeleton />;
  }
  if (!data.report) {
    return (
      <EmptyState
        title="Nothing played yet"
        action={
          <LinkButton to="/settings/account">Import your history</LinkButton>
        }>
        Insights need a listening history. Import the extended streaming history
        that Spotify sends you, or come back after some days of music.
      </EmptyState>
    );
  }
  return children(data as Ready<Name>);
}
