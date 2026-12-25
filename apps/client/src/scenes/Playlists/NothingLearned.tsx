import { ReactNode } from "react";

import { StepProgress } from "../../components/JobProgress";
import { Sorting } from "../../services/apis/playlists";
import { EmptyState, formatPlural } from "../../ui";

/** Before the app has learned the playlists of the user. */
export function NothingLearned({
  sorting: { updating, learnable },
  action,
}: {
  sorting: Sorting;
  /** Starts it by hand. */
  action: ReactNode;
}) {
  if (learnable === 0) {
    return (
      <EmptyState title="You have no playlists of your own yet">
        The app learns from playlists that you made yourself: which artists,
        genres and years belong together. Create one in Spotify with at least 8
        songs, and the app learns it within a day.
      </EmptyState>
    );
  }
  return updating ? (
    <EmptyState
      title="Learning your playlists"
      action={
        <StepProgress
          label={formatPlural(learnable, "playlist")}
          detail="usually less than a minute"
        />
      }>
      The app hides songs from itself and guesses where they belong, to find out
      how well it understands each playlist. The result appears here by itself.
    </EmptyState>
  ) : (
    <EmptyState title="Nothing learned yet" action={action}>
      The app looks at the playlists that you made yourself: their artists,
      genres and years, and what you play together. Nothing changes in Spotify.
    </EmptyState>
  );
}
