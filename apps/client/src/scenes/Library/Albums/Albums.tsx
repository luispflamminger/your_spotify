import { Close, OpenInNew } from "@mui/icons-material";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useState } from "react";
import { Link } from "react-router-dom";

import { activityApi } from "../../../services/apis/activity";
import {
  AlbumForYou,
  AlbumProgress,
  libraryApi,
} from "../../../services/apis/library";
import {
  Artwork,
  Button,
  EmptyState,
  EntityList,
  EntityRow,
  ErrorState,
  Section,
  SkeletonRows,
  useQuery,
} from "../../../ui";
import { Dock } from "../Dock";
import { artistNames, spotifyUrl } from "../links";
import { describeChange, Notice, requestFailed } from "../notice";
import { Coverage, CoverageLegend } from "./Coverage";

import s from "./Albums.module.css";

const PAGE_LENGTH = 12;

interface AlbumsProps {
  version: string | undefined;
  onChange: () => void;
}

export function Albums({ version, onChange }: AlbumsProps) {
  const { data, error, refetch } = useQuery(
    `library-albums-${version}`,
    libraryApi.albums,
  );
  const [busy, setBusy] = useState<string>();
  const [notice, setNotice] = useState<Notice>();
  const [length, setLength] = useState(PAGE_LENGTH);

  if (!data) {
    return error ? (
      <ErrorState what="your albums" onRetry={refetch} />
    ) : (
      <SkeletonRows count={8} />
    );
  }
  const { forYou, unfinished } = data;

  /** Runs an action for one album, then loads what is left. */
  async function run(id: string, action: () => Promise<Notice | undefined>) {
    setBusy(id);
    try {
      setNotice(await action());
    } catch {
      setNotice(requestFailed);
    }
    await refetch();
    onChange();
    setBusy(undefined);
  }

  const restore = (id: string) => () =>
    run(id, async () => {
      await libraryApi.restoreAlbums([id]);
      return undefined;
    });

  const save = ({ id }: AlbumForYou) =>
    run(id, async () => {
      const { data: result } = await libraryApi.saveAlbums([id]);
      const { activityId } = result;
      return {
        ...describeChange(result, "Saved", "album"),
        action: activityId
          ? { label: "Undo", run: () => undo(id, activityId) }
          : undefined,
      };
    });

  const undo = (id: string, activityId: string) =>
    run(id, async () => {
      await activityApi.undo(activityId);
      return {
        text: "Undone. The app will not suggest the album again.",
        action: { label: "Suggest again", run: restore(id) },
      };
    });

  const dismiss = ({ id, name }: AlbumForYou) =>
    run(id, async () => {
      await libraryApi.dismissAlbums([id]);
      return {
        text: `Dismissed ${name}`,
        action: { label: "Undo", run: restore(id) },
      };
    });

  return (
    <>
      <Section
        title="Albums for you"
        description="You like some of their songs, but there is more to hear. An album is higher up if you like many of its songs, play it often or lately, and like the artist."
        actions={forYou.length > 0 && <CoverageLegend />}>
        {forYou.length === 0 ? (
          <EmptyState title="No album stands out yet">
            Like two or more songs of an album, and it appears here if you have
            not heard the rest of it.
          </EmptyState>
        ) : (
          <ul className={s.grid}>
            <AnimatePresence initial={false} mode="popLayout">
              {forYou.slice(0, length).map((album) => (
                <AlbumTile
                  key={album.id}
                  album={album}
                  busy={busy === album.id}
                  disabled={busy !== undefined}
                  onSave={() => void save(album)}
                  onDismiss={() => void dismiss(album)}
                />
              ))}
            </AnimatePresence>
          </ul>
        )}
        {forYou.length > length && (
          <Button
            className={s.more}
            onClick={() => setLength(length + PAGE_LENGTH)}>
            Show more
          </Button>
        )}
      </Section>

      {unfinished.length > 0 && (
        <Section
          title="Finish these"
          description="You saved them, but have not heard all of their songs. Almost finished ones first.">
          <div className={s.unfinished}>
            <EntityList>
              {unfinished.map((album) => (
                <EntityRow
                  key={album.id}
                  name={album.name}
                  images={album.image}
                  to={`/album/${album.id}`}
                  size={56}
                  detail={
                    <>
                      {artistNames(album.artists)}
                      <span className={s.reason}>{album.reason}</span>
                      <Coverage album={album} />
                    </>
                  }
                  trailing={<ListenLink album={album} />}
                />
              ))}
            </EntityList>
          </div>
        </Section>
      )}
      <p className={s.footnote}>
        A song counts as heard after one play on any release, as far as this app
        knows your history.
      </p>
      <Dock notice={notice} onNotice={setNotice} />
    </>
  );
}

function ListenLink({ album }: { album: AlbumProgress }) {
  return (
    <a
      className={s.listen}
      href={spotifyUrl("album", album.id)}
      target="_blank"
      rel="noreferrer"
      aria-label={`Open ${album.name} in Spotify`}
      title="Open in Spotify">
      <OpenInNew />
    </a>
  );
}

/** What else speaks for the album, from the parts of its score. */
function describeParts({ parts }: AlbumForYou) {
  return [
    ...(parts.artist >= 0.7 ? ["an artist you like a lot"] : []),
    ...(parts.plays >= 0.6 ? ["played often"] : []),
    ...(parts.recent >= 0.8 ? ["played lately"] : []),
  ].join(", ");
}

function AlbumTile({
  album,
  busy,
  disabled,
  onSave,
  onDismiss,
}: {
  album: AlbumForYou;
  busy: boolean;
  disabled: boolean;
  onSave: () => void;
  onDismiss: () => void;
}) {
  const reduced = useReducedMotion();
  const more = describeParts(album);
  return (
    <motion.li
      className={s.tile}
      layout={reduced ? false : "position"}
      exit={{ opacity: 0, scale: reduced ? 1 : 0.94 }}
      transition={{ duration: 0.22, ease: [0.2, 0.8, 0.2, 1] }}>
      <Link to={`/album/${album.id}`} className={s.cover} tabIndex={-1}>
        <Artwork images={album.image} name={album.name} size="fill" />
      </Link>
      <Coverage album={album} />
      <div className={s.texts}>
        <Link to={`/album/${album.id}`}>{album.name}</Link>
        <span>{artistNames(album.artists)}</span>
        <p>
          {album.reason}
          {more && ` (${more})`}.
        </p>
      </div>
      <div className={s.actions}>
        <Button
          size="sm"
          busy={busy}
          disabled={disabled}
          aria-label={`Save ${album.name}`}
          onClick={onSave}>
          Save
        </Button>
        <Button
          size="sm"
          variant="ghost"
          icon={<Close />}
          disabled={disabled}
          aria-label={`Dismiss ${album.name}`}
          title="Dismiss"
          onClick={onDismiss}
        />
        <ListenLink album={album} />
      </div>
    </motion.li>
  );
}
