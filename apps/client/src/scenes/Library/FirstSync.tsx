import { StepProgress } from "../../components/JobProgress";
import { LibraryList, LibraryStatus } from "../../services/apis/library";
import { Button, EmptyState, formatCount, formatTimeLeft } from "../../ui";

/** In the order in which the server reads them. */
const LISTS: [LibraryList, string][] = [
  ["tracks", "Liked songs"],
  ["albums", "Saved albums"],
  ["artists", "Followed artists"],
  ["playlists", "Playlists"],
];

function ReadingProgress({ reading }: Pick<LibraryStatus, "reading">) {
  const step = LISTS.findIndex(([list]) => list === reading?.list);
  if (!reading || step < 0) {
    return <StepProgress label="Asking Spotify" />;
  }
  const { done, total, secondsLeft } = reading;
  return (
    <StepProgress
      label={`${step + 1} of ${LISTS.length}: ${LISTS[step]![1]}`}
      value={total ? done / total : undefined}
      detail={
        total
          ? [
              `${formatCount(done)} of ${formatCount(total)}`,
              ...(secondsLeft === undefined
                ? []
                : [formatTimeLeft(secondsLeft)]),
            ].join(", ")
          : undefined
      }
    />
  );
}

/** Before the library was read for the first time. */
export function FirstSync({
  status: { syncing, failed, reading },
  onStart,
}: {
  status: LibraryStatus;
  onStart: () => Promise<void>;
}) {
  if (syncing) {
    return (
      <EmptyState
        title="Reading your library"
        action={<ReadingProgress reading={reading} />}>
        The first time takes a minute or two, longer with many playlists. You
        can leave this page. It fills itself when all is there.
      </EmptyState>
    );
  }
  return (
    <EmptyState
      title={
        failed.length > 0
          ? "Spotify did not send your complete library"
          : "Your library is not here yet"
      }
      action={
        <Button variant="primary" onClick={() => void onStart()}>
          {failed.length > 0 ? "Try again" : "Read my library"}
        </Button>
      }>
      The app reads your liked songs, saved albums, followed artists and
      playlists from Spotify, and then again every 15 minutes. It changes
      nothing without asking you.
    </EmptyState>
  );
}
