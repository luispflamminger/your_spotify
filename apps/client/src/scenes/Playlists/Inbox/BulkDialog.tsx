import { useState } from "react";

import { InboxItem, playlistsApi } from "../../../services/apis/playlists";
import {
  Button,
  Dialog,
  ErrorState,
  formatPlural,
  formatShare,
  Range,
  SkeletonRows,
  useQuery,
} from "../../../ui";

import s from "./Inbox.module.css";

/** The server sends at most this many at once. */
const MAX_SONGS = 200;

interface BulkDialogProps {
  total: number;
  nameOf: (playlistId: string) => string;
  onClose: () => void;
  onAccept: (items: InboxItem[]) => Promise<void>;
}

/** Accepts all songs over a chosen confidence, playlist by playlist. */
export function BulkDialog({
  total,
  nameOf,
  onClose,
  onAccept,
}: BulkDialogProps) {
  const { data, error, refetch } = useQuery("playlists-inbox-all", () =>
    playlistsApi.inbox(MAX_SONGS),
  );
  const [from, setFrom] = useState(0.8);
  const [without, setWithout] = useState<string[]>([]);

  const sure = (data?.items ?? []).filter(
    ({ targets }) => targets[0]!.confidence >= from,
  );
  const groups = new Map<string, InboxItem[]>();
  for (const item of sure) {
    const { playlistId } = item.targets[0]!;
    groups.set(playlistId, [...(groups.get(playlistId) ?? []), item]);
  }
  const accepted = sure.filter(
    ({ targets }) => !without.includes(targets[0]!.playlistId),
  );

  return (
    <Dialog
      open
      onClose={onClose}
      title="Accept many songs"
      description={`Each song goes into its best playlist.${total > MAX_SONGS ? ` These are the first ${MAX_SONGS} songs, open this again for the rest.` : ""}`}
      actions={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            disabled={accepted.length === 0}
            onClick={() => void onAccept(accepted)}>
            Add {formatPlural(accepted.length, "song")}
          </Button>
        </>
      }>
      {data ? (
        <>
          <Range
            label="How sure the app must be"
            value={from}
            min={0.5}
            max={0.95}
            step={0.05}
            display={`At least ${formatShare(from)}`}
            onChange={setFrom}
          />
          <ul className={s.selection}>
            {[...groups]
              .sort((a, b) => b[1].length - a[1].length)
              .map(([id, items]) => (
                <li key={id}>
                  <label>
                    <input
                      type="checkbox"
                      checked={!without.includes(id)}
                      onChange={() =>
                        setWithout(
                          without.includes(id)
                            ? without.filter((other) => other !== id)
                            : [...without, id],
                        )
                      }
                    />
                    <span>{nameOf(id)}</span>
                    <span>{formatPlural(items.length, "song")}</span>
                  </label>
                </li>
              ))}
          </ul>
          {groups.size === 0 && (
            <p className={s.summary}>
              The app is not this sure about any song.
            </p>
          )}
        </>
      ) : error ? (
        <ErrorState what="your songs" onRetry={refetch} />
      ) : (
        <SkeletonRows count={3} />
      )}
    </Dialog>
  );
}
