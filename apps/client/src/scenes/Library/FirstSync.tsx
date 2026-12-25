import { LibraryStatus } from "../../services/apis/library";
import { Button, EmptyState } from "../../ui";

/** Before the library was read for the first time. */
export function FirstSync({
  status: { syncing, failed },
  onStart,
}: {
  status: LibraryStatus;
  onStart: () => Promise<void>;
}) {
  if (syncing) {
    return (
      <EmptyState
        title="Reading your library"
        action={<Button busy>Reading</Button>}>
        This takes a minute or two for a large library. You can leave this page
        and come back later.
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
