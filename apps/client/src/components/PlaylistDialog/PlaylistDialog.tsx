import { PlaylistAdd, Search } from "@mui/icons-material";
import { FormEvent, useState } from "react";
import { useSelector } from "react-redux";

import { api } from "../../services/apis/api";
import {
  clearPlaylistContext,
  setPlaylistContext,
} from "../../services/redux/modules/playlist/reducer";
import { selectPlaylistContext } from "../../services/redux/modules/playlist/selector";
import { addToPlaylist } from "../../services/redux/modules/playlist/thunk";
import {
  Playlist,
  PlaylistContext,
} from "../../services/redux/modules/playlist/types";
import { useAppDispatch } from "../../services/redux/tools";
import {
  Artwork,
  Button,
  Chip,
  Dialog,
  EmptyState,
  ErrorState,
  formatPlural,
  Segmented,
  SkeletonRows,
  TextField,
  useQuery,
} from "../../ui";

import s from "./index.module.css";

/** How many songs a new playlist has if the user does not change it. */
export const DEFAULT_PLAYLIST_NB = 50;

const COUNTS = [10, 25, 50, 100];
const MAX_COUNT = 1000;

const WHAT: Record<PlaylistContext["type"], string> = {
  top: "Your top songs of the chosen time range",
  affinity: "The songs that you have in common",
  "top-artist": "Your top songs of this artist",
  specific: "",
};

function describe(context: PlaylistContext) {
  return context.type === "specific"
    ? formatPlural(context.songIds.length, "song")
    : WHAT[context.type];
}

/** Opens when `setPlaylistContext` says which songs to put into a playlist. */
export function PlaylistDialog() {
  const dispatch = useAppDispatch();
  const context = useSelector(selectPlaylistContext);
  return (
    <Dialog
      open={context !== null}
      onClose={() => dispatch(clearPlaylistContext())}
      title="Add to a playlist"
      description={context && describe(context)}>
      {context && <PlaylistForm context={context} />}
    </Dialog>
  );
}

function PlaylistForm({ context }: { context: PlaylistContext }) {
  const dispatch = useAppDispatch();
  const [target, setTarget] = useState<"new" | "existing">("new");
  const [name, setName] = useState("");
  const [playlist, setPlaylist] = useState<Playlist>();
  const [busy, setBusy] = useState(false);

  const hasCount = context.type !== "specific";
  const ready =
    (target === "new" ? name.trim() !== "" : playlist !== undefined) &&
    (!hasCount || context.nb > 0);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!ready) {
      return;
    }
    setBusy(true);
    await dispatch(
      addToPlaylist(
        target === "existing" && playlist
          ? { id: playlist.id, name: playlist.name, context }
          : { name: name.trim(), context },
      ),
    );
    setBusy(false);
  }

  return (
    <form className={s.form} onSubmit={submit}>
      <Segmented
        label="Playlist"
        value={target}
        onChange={setTarget}
        options={[
          { value: "new", label: "New playlist" },
          { value: "existing", label: "Existing playlist" },
        ]}
      />
      {target === "new" ? (
        <TextField
          label="Name"
          value={name}
          maxLength={100}
          autoFocus
          onChange={setName}
        />
      ) : (
        <PlaylistChoice value={playlist} onChange={setPlaylist} />
      )}
      {hasCount && (
        <CountChoice
          value={context.nb}
          onChange={(nb) => dispatch(setPlaylistContext({ ...context, nb }))}
        />
      )}
      <Button
        type="submit"
        variant="primary"
        icon={<PlaylistAdd />}
        busy={busy}
        disabled={!ready}>
        {target === "new" ? "Create playlist" : "Add songs"}
      </Button>
    </form>
  );
}

interface PlaylistChoiceProps {
  value: Playlist | undefined;
  onChange: (playlist: Playlist) => void;
}

function PlaylistChoice({ value, onChange }: PlaylistChoiceProps) {
  const [text, setText] = useState("");
  const { data, error, refetch } = useQuery("playlists", api.getPlaylists);

  if (error) {
    return <ErrorState what="your playlists" onRetry={refetch} />;
  }
  if (!data) {
    return <SkeletonRows count={4} />;
  }
  if (data.length === 0) {
    return (
      <EmptyState title="No playlists yet">
        Create a new one with these songs.
      </EmptyState>
    );
  }
  const found = data.filter((playlist) =>
    playlist.name.toLowerCase().includes(text.trim().toLowerCase()),
  );
  return (
    <div className={s.playlists}>
      <TextField
        label="Find a playlist"
        hideLabel
        placeholder="Find a playlist"
        type="search"
        icon={<Search />}
        value={text}
        onChange={setText}
      />
      <div className={s.list} role="radiogroup" aria-label="Playlist">
        {found.map((playlist) => (
          <label key={playlist.id}>
            <input
              type="radio"
              name="playlist"
              checked={value?.id === playlist.id}
              onChange={() => onChange(playlist)}
            />
            <Artwork images={playlist.images} name={playlist.name} size={40} />
            <span>{playlist.name}</span>
          </label>
        ))}
        {found.length === 0 && <p>No playlist has this name.</p>}
      </div>
    </div>
  );
}

interface CountChoiceProps {
  value: number;
  onChange: (count: number) => void;
}

function CountChoice({ value, onChange }: CountChoiceProps) {
  return (
    <div className={s.count}>
      <TextField
        label="Number of songs"
        type="number"
        min={1}
        max={MAX_COUNT}
        value={value || ""}
        onChange={(text) =>
          onChange(
            Math.min(MAX_COUNT, Math.max(0, Math.floor(Number(text) || 0))),
          )
        }
      />
      {COUNTS.map((count) => (
        <Chip
          key={count}
          selected={count === value}
          onClick={() => onChange(count)}>
          {count}
        </Chip>
      ))}
    </div>
  );
}
