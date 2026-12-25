import { AutoAwesome, Tune } from "@mui/icons-material";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";

import { ReconnectBanner } from "../../components/ReconnectBanner";
import { libraryApi } from "../../services/apis/library";
import { playlistsApi } from "../../services/apis/playlists";
import {
  EmptyState,
  ErrorState,
  LinkButton,
  Page,
  SkeletonRows,
  TabLinks,
  useQuery,
} from "../../ui";
import { Inbox } from "./Inbox/Inbox";
import { Learning } from "./Learning/Learning";
import { MixBuilder } from "./MixBuilder/MixBuilder";
import { Overview } from "./Overview/Overview";
import { RuleBuilder } from "./RuleBuilder/RuleBuilder";
import { SmartPlaylistPage } from "./SmartPlaylistPage";

const tabs = (open: number | undefined) => (
  <TabLinks
    label="Playlists"
    tabs={[
      { to: "/playlists", label: "Your playlists", end: true },
      { to: "/playlists/inbox", label: "Inbox", count: open },
      { to: "/playlists/learning", label: "What the app learned" },
    ]}
  />
);

/** The pages with tabs. The builders are pages of their own. */
function Tabs() {
  const { pathname } = useLocation();
  // Only for the number in the tab.
  const inbox = useQuery(`playlists-count-${pathname}`, () =>
    playlistsApi.inbox(1),
  );
  return (
    <Page
      title="Playlists"
      description="Mixes from a few songs, playlists that follow your rules, and help with the songs you like but never sort."
      actions={
        <>
          <LinkButton to="/playlists/rules" icon={<Tune />}>
            New from rules
          </LinkButton>
          <LinkButton
            to="/playlists/mix"
            variant="primary"
            icon={<AutoAwesome />}>
            New mix
          </LinkButton>
        </>
      }
      toolbar={tabs(inbox.data?.counts.new)}>
      <Routes>
        <Route index element={<Overview />} />
        <Route path="inbox" element={<Inbox />} />
        <Route path="learning" element={<Learning />} />
        <Route path="*" element={<Navigate to="/playlists" replace />} />
      </Routes>
    </Page>
  );
}

export default function Playlists() {
  const { data, error, refetch } = useQuery(
    "library-status",
    libraryApi.status,
  );
  if (data?.ready && !data.needsReconnect) {
    return (
      <Routes>
        <Route path="mix" element={<MixBuilder />} />
        <Route path="rules" element={<RuleBuilder />} />
        <Route path="smart/:id" element={<SmartPlaylistPage />} />
        <Route path="*" element={<Tabs />} />
      </Routes>
    );
  }
  return (
    <Page title="Playlists">
      {data?.needsReconnect ? (
        <ReconnectBanner>
          Playlists need permissions that Spotify has not granted yet: to read
          your liked songs, and to create and change your playlists. Sign in
          once more to grant them.
        </ReconnectBanner>
      ) : data ? (
        <EmptyState
          title="Your library comes first"
          action={<LinkButton to="/library">Open the library</LinkButton>}>
          The app makes playlists from your liked songs. It has not read them
          completely yet.
        </EmptyState>
      ) : error ? (
        <ErrorState what="your playlists" onRetry={refetch} />
      ) : (
        <SkeletonRows count={6} />
      )}
    </Page>
  );
}
