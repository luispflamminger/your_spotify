import { libraryApi } from "../../services/apis/library";
import { usePolling, useQuery } from "../../ui";

const READING_MS = 2000;
/** The server starts the first sync by itself, soon after the sign-in. */
const WAITING_MS = 5000;

/** The state of the library, always up to date while the server reads it. */
export function useLibraryStatus() {
  const status = useQuery("library-status", libraryApi.status);
  const { data, refetch, setData } = status;
  const syncing = data?.syncing ?? false;
  usePolling(
    syncing || (data !== undefined && !data.ready && !data.needsReconnect),
    refetch,
    syncing ? READING_MS : WAITING_MS,
  );

  async function sync() {
    await libraryApi.sync();
    setData((previous) => ({ ...previous, syncing: true }));
  }

  return { ...status, sync };
}
