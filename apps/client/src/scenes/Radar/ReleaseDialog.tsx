import {
  FavoriteBorder,
  OpenInNew,
  PlaylistAdd,
  Search,
} from "@mui/icons-material";
import { isAxiosError } from "axios";
import { useState } from "react";
import { Link } from "react-router-dom";

import { radarApi, Release } from "../../services/apis/radar";
import {
  Artwork,
  Button,
  Dialog,
  EntityList,
  EntityRow,
  ErrorState,
  formatPlural,
  LinkButton,
  SkeletonRows,
  useQuery,
} from "../../ui";
import { formatDay } from "./dates";
import { TYPE_NAMES } from "./ReleaseCover";
import { useMessage } from "./useMessage";

import s from "./releases.module.css";

const REASONS: Record<string, string> = {
  NOT_AT_SPOTIFY: "This release was not found at Spotify",
  MISSING_PERMISSION: "Sign in to Spotify again in the settings to allow this",
  SPOTIFY_CONNECTION_LOST:
    "The connection to Spotify has ended. Connect again first",
  READ_ONLY: "This server cannot change your Spotify account",
  BUSY: "Spotify does not answer now. Try again later",
  NO_PLAYLIST: "You cannot add songs to this playlist",
  NOTHING_TO_ADD: "All songs are in the playlist already",
};

const explain = (error: unknown) =>
  (isAxiosError<{ code?: string }>(error) &&
    REASONS[error.response?.data?.code ?? ""]) ||
  "That did not work. Try again later";

interface PlaylistChoiceProps {
  onChoose: (playlist: { id: string; name: string }) => void;
  busy: boolean;
}

function PlaylistChoice({ onChoose, busy }: PlaylistChoiceProps) {
  const { data, error, refetch } = useQuery(
    "radar-playlists",
    radarApi.playlists,
  );
  if (!data) {
    return error ? (
      <ErrorState what="your playlists" onRetry={refetch} />
    ) : (
      <SkeletonRows count={4} />
    );
  }
  if (data.length === 0) {
    return <p>You have no playlists that you can change.</p>;
  }
  return (
    <div className={s.playlists}>
      <EntityList>
        {data.map(({ id, name, image, total }) => (
          <EntityRow
            key={id}
            name={name}
            images={image ? [{ url: image, width: 300, height: 300 }] : []}
            detail={formatPlural(total, "song")}
            trailing={
              <Button
                size="sm"
                disabled={busy}
                aria-label={`Add to ${name}`}
                onClick={() => onChoose({ id, name })}>
                Add
              </Button>
            }
          />
        ))}
      </EntityList>
    </div>
  );
}

interface ReleaseDialogProps {
  release: Release;
  canSave: boolean;
  canAddToPlaylist: boolean;
  onClose: () => void;
  onSaved: () => void;
}

export function ReleaseDialog({
  release,
  canSave,
  canAddToPlaylist,
  onClose,
  onSaved,
}: ReleaseDialogProps) {
  const [choosesPlaylist, setChoosesPlaylist] = useState(false);
  const [busy, setBusy] = useState(false);
  const showMessage = useMessage();
  const isAtSpotify = release.spotifyId !== undefined;

  const run = async (action: () => Promise<string>) => {
    setBusy(true);
    try {
      showMessage("success", await action());
    } catch (error) {
      showMessage("error", explain(error));
    }
    setBusy(false);
  };

  const save = () =>
    run(async () => {
      await radarApi.saveRelease(release.id);
      onSaved();
      return `Saved ${release.title} to your library`;
    });

  const addTo = (playlist: { id: string; name: string }) =>
    run(async () => {
      const { data } = await radarApi.addReleaseToPlaylist(
        release.id,
        playlist.id,
      );
      setChoosesPlaylist(false);
      return `Added ${formatPlural(data.added, "song")} to ${playlist.name}`;
    });

  if (choosesPlaylist) {
    return (
      <Dialog
        open
        onClose={() => setChoosesPlaylist(false)}
        title="Add songs to a playlist"
        description={`All songs of ${release.title} that are not in it yet.`}>
        <PlaylistChoice onChoose={addTo} busy={busy} />
      </Dialog>
    );
  }

  return (
    <Dialog open onClose={onClose} title={release.title}>
      <div className={s.details}>
        <Artwork
          images={release.images}
          name={release.title}
          size="fill"
          eager
        />
        <div>
          <p className={s.artists}>
            {release.artists.map(({ name, artistId }, index) => (
              <span key={name}>
                {index > 0 && ", "}
                {artistId ? (
                  <Link to={`/artist/${artistId}`}>{name}</Link>
                ) : (
                  name
                )}
              </span>
            ))}
          </p>
          <p>
            {[
              TYPE_NAMES[release.type],
              release.tracks && formatPlural(release.tracks, "song"),
              `${release.announced ? "comes out" : "out since"} ${formatDay(release.releaseDate)}`,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
          <p>
            {release.isFeature
              ? `${release.reason.artist} is a guest on it. You know them from ${release.reason.text}.`
              : `${release.reason.artist}: ${release.reason.text}.`}
          </p>
          {release.isNewEdition && (
            <p>A new edition of a release that is older.</p>
          )}
          {release.listened && <p>You have played songs of it already.</p>}
        </div>
      </div>
      <div className={s.buttons}>
        <LinkButton
          variant="primary"
          icon={isAtSpotify ? <OpenInNew /> : <Search />}
          to={release.spotifyUrl}
          target="_blank"
          rel="noreferrer">
          {isAtSpotify ? "Open in Spotify" : "Search in Spotify"}
        </LinkButton>
        {isAtSpotify && canSave && (
          <Button
            icon={<FavoriteBorder />}
            busy={busy}
            disabled={release.inLibrary}
            onClick={save}>
            {release.inLibrary ? "In your library" : "Save to library"}
          </Button>
        )}
        {isAtSpotify && canAddToPlaylist && !release.announced && (
          <Button
            icon={<PlaylistAdd />}
            onClick={() => setChoosesPlaylist(true)}>
            Add songs to playlist
          </Button>
        )}
        <LinkButton
          variant="ghost"
          to={release.deezerUrl}
          target="_blank"
          rel="noreferrer">
          Previews on Deezer
        </LinkButton>
      </div>
    </Dialog>
  );
}
