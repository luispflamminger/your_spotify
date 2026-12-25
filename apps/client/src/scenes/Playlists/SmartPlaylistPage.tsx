import { DeleteOutlined, OpenInNew, Refresh } from "@mui/icons-material";
import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";

import { playlistsApi } from "../../services/apis/playlists";
import {
  Button,
  Dialog,
  EmptyState,
  ErrorState,
  formatListening,
  formatPlural,
  formatRelative,
  LinkButton,
  Page,
  SkeletonRows,
  Switch,
  useQuery,
} from "../../ui";
import { Dock } from "../Library/Dock";
import { spotifyUrl } from "../Library/links";
import { Notice, requestFailed } from "../Library/notice";
import { SongList } from "./SongList";

import s from "./SmartPlaylistPage.module.css";

/** One playlist that the app made. */
export function SmartPlaylistPage() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const { data, error, refetch, setData } = useQuery(
    `smart-playlist-${id}`,
    () => playlistsApi.one(id),
  );
  const [refreshing, setRefreshing] = useState(false);
  const [forgetting, setForgetting] = useState(false);
  const [notice, setNotice] = useState<Notice>();

  async function refresh() {
    setRefreshing(true);
    try {
      const {
        added,
        removed,
        kept,
        error: problem,
      } = (await playlistsApi.refresh(id)).data;
      setNotice({
        text: kept
          ? "No song matches any more. The playlist stays as it is."
          : problem
            ? "Spotify did not accept all changes. The app tries again tomorrow."
            : added + removed === 0
              ? "Nothing to change: the playlist is up to date."
              : `${added} added, ${removed} removed`,
        failed: Boolean(problem),
      });
      await refetch();
    } catch {
      setNotice(requestFailed);
    }
    setRefreshing(false);
  }

  async function setAutoUpdate(autoUpdate: boolean) {
    setData((previous) => ({ ...previous, autoUpdate }));
    try {
      await playlistsApi.setAutoUpdate(id, autoUpdate);
    } catch {
      setData((previous) => ({ ...previous, autoUpdate: !autoUpdate }));
      setNotice(requestFailed);
    }
  }

  async function forget() {
    try {
      await playlistsApi.forget(id);
      await navigate("/playlists");
    } catch {
      setForgetting(false);
      setNotice(requestFailed);
    }
  }

  if (!data) {
    return (
      <Page title="Playlist">
        {error ? (
          <ErrorState what="this playlist" onRetry={refetch} />
        ) : (
          <SkeletonRows count={8} />
        )}
      </Page>
    );
  }
  const duration = data.songs.reduce(
    (sum, song) => sum + song.track.durationMs,
    0,
  );
  return (
    <Page
      title={data.name}
      artwork={data.songs[0]?.track.album.image}
      description={
        <>
          {formatPlural(data.songs.length, "song")}, {formatListening(duration)}
          {data.refreshedAt &&
            `. Last updated ${formatRelative(data.refreshedAt)}`}
        </>
      }
      actions={
        <>
          <LinkButton to="/playlists">All playlists</LinkButton>
          {!data.detached && data.spotifyId && (
            <LinkButton
              variant="primary"
              icon={<OpenInNew />}
              to={spotifyUrl("playlist", data.spotifyId)}
              target="_blank"
              rel="noreferrer">
              Open in Spotify
            </LinkButton>
          )}
        </>
      }>
      {data.detached ? (
        <EmptyState
          title="You deleted this playlist in Spotify"
          action={
            <Button onClick={() => void forget()}>Remove from this list</Button>
          }>
          The app does not create it again. These were its songs.
        </EmptyState>
      ) : (
        <div className={s.settings}>
          <Switch
            checked={data.autoUpdate}
            onChange={(checked) => void setAutoUpdate(checked)}
            label="Update every day"
            description="The app changes only songs that it added itself."
          />
          <Button
            icon={<Refresh />}
            busy={refreshing}
            onClick={() => void refresh()}>
            Update now
          </Button>
          <Button
            variant="ghost"
            icon={<DeleteOutlined />}
            onClick={() => setForgetting(true)}>
            Stop managing
          </Button>
        </div>
      )}
      {data.lastError && !data.detached && (
        <p className={s.problem} role="alert">
          The last update did not finish: {data.lastError}
        </p>
      )}
      <SongList songs={data.songs} />
      <Dialog
        open={forgetting}
        onClose={() => setForgetting(false)}
        title="Stop managing this playlist?"
        description="It stays in Spotify as a normal playlist. The app does not update it any more."
        actions={
          <>
            <Button variant="ghost" onClick={() => setForgetting(false)}>
              Cancel
            </Button>
            <Button variant="danger" onClick={() => void forget()}>
              Stop managing
            </Button>
          </>
        }
      />
      <Dock notice={notice} onNotice={setNotice} />
    </Page>
  );
}
