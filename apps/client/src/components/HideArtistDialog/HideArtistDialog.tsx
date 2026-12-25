import { useState } from "react";
import { useSelector } from "react-redux";

import { selectBlacklistedArtists } from "../../services/redux/modules/user/selector";
import {
  blacklistArtist,
  unblacklistArtist,
} from "../../services/redux/modules/user/thunk";
import { useAppDispatch } from "../../services/redux/tools";
import { Button, Dialog } from "../../ui";

interface HideArtistDialogProps {
  /** The dialog is open while there is an artist. */
  artist: { id: string; name: string } | undefined;
  onClose: () => void;
}

/** Asks before an artist disappears from all statistics, or comes back. */
export function HideArtistDialog({ artist, onClose }: HideArtistDialogProps) {
  const dispatch = useAppDispatch();
  const hiddenArtists = useSelector(selectBlacklistedArtists);
  const [busy, setBusy] = useState(false);
  const isHidden = artist !== undefined && hiddenArtists.includes(artist.id);

  async function confirm() {
    if (!artist) {
      return;
    }
    setBusy(true);
    await dispatch(
      isHidden ? unblacklistArtist(artist.id) : blacklistArtist(artist.id),
    );
    setBusy(false);
    onClose();
  }

  return (
    <Dialog
      open={artist !== undefined}
      onClose={onClose}
      title={`${isHidden ? "Show" : "Hide"} ${artist?.name ?? "this artist"}${isHidden ? " again" : ""}?`}
      description={
        isHidden
          ? "Their songs appear in all statistics and in your history again."
          : "Their songs disappear from all statistics and from your history. Nothing is deleted: you can show the artist again at any time."
      }
      actions={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant={isHidden ? "primary" : "danger"}
            busy={busy}
            onClick={confirm}>
            {isHidden ? "Show artist" : "Hide artist"}
          </Button>
        </>
      }
    />
  );
}
