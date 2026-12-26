import { Add } from "@mui/icons-material";
import { useState } from "react";

import { playlistsApi, Proposal } from "../../../services/apis/playlists";
import {
  Button,
  Dialog,
  formatCount,
  formatPlural,
  Section,
  TextField,
  useQuery,
} from "../../../ui";
import { artistNames } from "../../Library/links";
import { Notice } from "../../Library/notice";
import { Collage } from "../Collage";

import s from "./Inbox.module.css";

const imagesOf = ({ tracks }: Proposal) => [
  ...new Set(tracks.flatMap((track) => track.album.image ?? [])),
];

/** New playlists for songs that fit into none of the user's. */
export function Proposals({
  unmatched,
  onNotice,
}: {
  unmatched: number;
  onNotice: (notice: Notice) => void;
}) {
  const { data, setData } = useQuery(
    "playlists-proposals",
    playlistsApi.proposals,
  );
  const [open, setOpen] = useState<Proposal>();
  const proposals = data?.proposals ?? [];

  if (proposals.length === 0) {
    return null;
  }
  return (
    <Section
      title="Maybe new playlists"
      description={`${formatCount(unmatched)} liked songs fit into none of your playlists well enough. Some of them belong together.`}>
      <div className={s.proposals}>
        {proposals.map((proposal) => (
          <div key={proposal.name} className={s.proposal}>
            <Collage images={imagesOf(proposal)} name={proposal.name} />
            <div>
              <strong>{proposal.name}</strong>
              <p>
                {formatPlural(proposal.tracks.length, "song")}, for example by{" "}
                {[
                  ...new Set(
                    proposal.tracks.map((track) =>
                      artistNames(track.artists.slice(0, 1)),
                    ),
                  ),
                ]
                  .slice(0, 3)
                  .join(", ")}
              </p>
              <Button
                size="sm"
                icon={<Add />}
                onClick={() => setOpen(proposal)}>
                Look and create
              </Button>
            </div>
          </div>
        ))}
      </div>
      {open && (
        <ProposalDialog
          proposal={open}
          onClose={() => setOpen(undefined)}
          onCreated={(name, added, missing) => {
            setData(({ proposals: old }) => ({
              proposals: old.filter((other) => other !== open),
            }));
            setOpen(undefined);
            const created = `Created “${name}” with ${formatPlural(added, "song")}.`;
            onNotice(
              missing > 0
                ? {
                    text: `${created} Spotify did not accept ${formatPlural(missing, "other song")}.`,
                    failed: true,
                  }
                : { text: `${created} You can undo it on the Activity page.` },
            );
          }}
        />
      )}
    </Section>
  );
}

function ProposalDialog({
  proposal,
  onClose,
  onCreated,
}: {
  proposal: Proposal;
  onClose: () => void;
  onCreated: (name: string, added: number, missing: number) => void;
}) {
  const [name, setName] = useState(proposal.name);
  const [without, setWithout] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const chosen = proposal.tracks.filter((track) => !without.includes(track.id));

  async function create() {
    setBusy(true);
    setFailed(false);
    try {
      const { data } = await playlistsApi.createProposal(
        name.trim(),
        chosen.map((track) => track.id),
      );
      onCreated(name.trim(), data.added, data.failed);
    } catch {
      setFailed(true);
      setBusy(false);
    }
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title="New playlist"
      description="It becomes a normal playlist of yours. The app learns it and suggests new songs for it."
      actions={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            busy={busy}
            disabled={!name.trim() || chosen.length === 0}
            onClick={() => void create()}>
            Create with {formatPlural(chosen.length, "song")}
          </Button>
        </>
      }>
      <TextField label="Name" value={name} maxLength={100} onChange={setName} />
      <ul className={s.selection}>
        {proposal.tracks.map((track) => (
          <li key={track.id}>
            <label>
              <input
                type="checkbox"
                checked={!without.includes(track.id)}
                onChange={() =>
                  setWithout(
                    without.includes(track.id)
                      ? without.filter((id) => id !== track.id)
                      : [...without, track.id],
                  )
                }
              />
              <span>{track.name}</span>
              <span>{artistNames(track.artists.slice(0, 1))}</span>
            </label>
          </li>
        ))}
      </ul>
      {failed && (
        <p className={s.error} role="alert">
          Spotify did not create the playlist. Try again in a few minutes.
        </p>
      )}
    </Dialog>
  );
}
