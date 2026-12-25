import { Refresh } from "@mui/icons-material";
import { useEffect } from "react";
import { Navigate, Route, Routes } from "react-router-dom";

import { ReconnectBanner } from "../../components/ReconnectBanner";
import { libraryApi, LibraryStatus } from "../../services/apis/library";
import {
  Button,
  ErrorState,
  formatRelative,
  Page,
  SkeletonRows,
  TabLinks,
  useQuery,
} from "../../ui";
import { Albums } from "./Albums/Albums";
import { Care } from "./Care/Care";
import { RuleReview } from "./Care/RuleReview";
import { FirstSync } from "./FirstSync";
import { Overview } from "./Overview/Overview";
import { Playlists } from "./Playlists/Playlists";

const POLL_MS = 2000;

const LIST_NAMES = {
  tracks: "liked songs",
  albums: "saved albums",
  artists: "followed artists",
  playlists: "playlists",
};

function describe({ syncing, syncedAt, failed, ready }: LibraryStatus) {
  if (!ready) {
    return undefined;
  }
  if (syncing) {
    return "Reading your library from Spotify…";
  }
  const problem =
    failed.length > 0
      ? ` The last try to read your ${failed.map((list) => LIST_NAMES[list]).join(" and ")} failed.`
      : "";
  return (
    syncedAt && `Last read from Spotify ${formatRelative(syncedAt)}.${problem}`
  );
}

export default function Library() {
  const status = useQuery("library-status", libraryApi.status);
  const { data, refetch } = status;
  const usable = data?.ready;
  // The pages load again when a sync has finished.
  const version = data?.syncedAt;
  const care = useQuery(
    usable ? `library-care-${version}` : null,
    libraryApi.care,
  );
  const syncing = data?.syncing ?? false;

  useEffect(() => {
    if (!syncing) {
      return undefined;
    }
    const timer = setInterval(() => void refetch(), POLL_MS);
    return () => clearInterval(timer);
  }, [syncing, refetch]);

  async function sync() {
    await libraryApi.sync();
    status.setData((previous) => ({ ...previous, syncing: true }));
  }

  /** After a change, or an error that says that the permissions are gone. */
  function onChange() {
    void care.refetch();
    void refetch();
  }

  const open = care.data?.rules.reduce((sum, rule) => sum + rule.open, 0);

  return (
    <Page
      title="Library"
      description={data && describe(data)}
      actions={
        usable &&
        !data.needsReconnect && (
          <Button icon={<Refresh />} busy={syncing} onClick={() => void sync()}>
            Read again
          </Button>
        )
      }
      toolbar={
        usable && (
          <TabLinks
            label="Library"
            tabs={[
              { to: "/library", label: "Overview", end: true },
              { to: "/library/care", label: "Care", count: open },
              { to: "/library/albums", label: "Albums for you" },
              { to: "/library/playlists", label: "Playlists" },
            ]}
          />
        )
      }>
      {data?.needsReconnect && (
        <ReconnectBanner>
          Your library needs permissions that Spotify has not granted yet: to
          see and change liked songs, saved albums, followed artists and
          playlists. Sign in once more to grant them.
        </ReconnectBanner>
      )}
      {!data ? (
        status.error ? (
          <ErrorState what="your library" onRetry={refetch} />
        ) : (
          <SkeletonRows count={8} />
        )
      ) : !usable ? (
        !data.needsReconnect && <FirstSync status={data} onStart={sync} />
      ) : (
        <Routes>
          <Route index element={<Overview key={version} open={open} />} />
          <Route
            path="care"
            element={<Care query={care} onChange={onChange} />}
          />
          <Route
            path="care/:rule"
            element={
              <RuleReview
                rules={care.data?.rules}
                version={version}
                onChange={onChange}
              />
            }
          />
          <Route
            path="albums"
            element={<Albums version={version} onChange={onChange} />}
          />
          <Route path="playlists" element={<Playlists version={version} />} />
          <Route path="*" element={<Navigate to="/library" replace />} />
        </Routes>
      )}
    </Page>
  );
}
