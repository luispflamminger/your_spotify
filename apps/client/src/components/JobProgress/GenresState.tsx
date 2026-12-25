import { ReactNode } from "react";

import { GenresProgress } from "../../services/apis/genres";
import { EmptyState, LinkButton, SkeletonRows } from "../../ui";
import { JobProgress } from "./JobProgress";

/** A page that needs genres, and has too few of them. */
export function GenresState({
  progress,
  children,
}: {
  progress: GenresProgress | undefined;
  /** What to say when all artists were looked up, and it is still too few. */
  children: (progress: GenresProgress) => ReactNode;
}) {
  if (!progress) {
    return <SkeletonRows count={3} />;
  }
  if (progress.total === 0) {
    return (
      <EmptyState
        title="Nothing played yet"
        action={
          <LinkButton to="/settings/account">Import your history</LinkButton>
        }>
        Genres come from the artists that you play and like. Import your
        history, or come back after some music.
      </EmptyState>
    );
  }
  if (progress.done < progress.total) {
    return (
      <EmptyState
        title="Looking up the genres of your artists"
        action={<JobProgress progress={progress} unit="artists looked up" />}>
        The app asks open music databases about each artist, the ones you play
        most first. The first genres appear here after a few minutes, you do not
        have to reload the page.
      </EmptyState>
    );
  }
  return children(progress);
}
