import { useState } from "react";
import { useNavigate } from "react-router-dom";

import {
  playlistsApi,
  SmartPlaylistInput,
} from "../../services/apis/playlists";
import { Button, Dialog, formatPlural, Switch, TextField } from "../../ui";

import s from "./SaveDialog.module.css";

interface SaveDialogProps {
  open: boolean;
  onClose: () => void;
  /** Kind and definition. The user chooses the name here. */
  playlist: SmartPlaylistInput;
  songs: number;
  excluded: string[];
  discover: boolean;
  autoUpdate: boolean;
  updateHint: string;
}

/** Asks for a name and creates the playlist in Spotify. */
export function SaveDialog({
  open,
  onClose,
  playlist,
  songs,
  excluded,
  discover,
  autoUpdate,
  updateHint,
}: SaveDialogProps) {
  const navigate = useNavigate();
  const [name, setName] = useState<string>();
  const [updates, setUpdates] = useState(autoUpdate);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const chosen = (name ?? playlist.name).trim();

  async function save() {
    setBusy(true);
    setFailed(false);
    try {
      const { data } = await playlistsApi.create(
        { ...playlist, name: chosen },
        { excluded, discover, autoUpdate: updates },
      );
      await navigate(`/playlists/smart/${data.id}`);
    } catch {
      setFailed(true);
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Save to Spotify"
      description={`Creates a private playlist with ${formatPlural(songs, "song")}. You can undo it on the Activity page.`}
      actions={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            busy={busy}
            disabled={!chosen}
            type="submit"
            form="save-playlist">
            Create playlist
          </Button>
        </>
      }>
      <form
        id="save-playlist"
        className={s.form}
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}>
        <TextField
          label="Name"
          value={name ?? playlist.name}
          maxLength={100}
          required
          onChange={setName}
        />
        <Switch
          checked={updates}
          onChange={setUpdates}
          label="Update every day"
          description={updateHint}
        />
        {failed && (
          <p className={s.error} role="alert">
            Spotify did not create the playlist. Try again in a few minutes.
          </p>
        )}
      </form>
    </Dialog>
  );
}
