import { OpenInNew, PlayArrow, PlaylistAdd } from "@mui/icons-material";
import { ComponentProps, Fragment, ReactNode } from "react";
import { Link } from "react-router-dom";

import { useIsGuest } from "../../services/hooks/hooks";
import { setPlaylistContext } from "../../services/redux/modules/playlist/reducer";
import { playTrack } from "../../services/redux/modules/user/thunk";
import { useAppDispatch } from "../../services/redux/tools";
import { spotifyUrl } from "../../services/spotify";
import { SpotifyImage } from "../../services/types";
import { EntityRow, Menu, MenuAction } from "../../ui";

interface Named {
  id: string;
  name: string;
}

/** A song that Spotify knows, or one that exists only in an import. */
const isPlayable = (id: string) => !id.startsWith("local-");

interface SongMenuProps {
  song: Named;
  artist?: string;
}

/** Play, add to a playlist, open in Spotify. Guests can only do the last. */
export function SongMenu({ song, artist }: SongMenuProps) {
  const dispatch = useAppDispatch();
  const isGuest = useIsGuest();
  const actions: MenuAction[] = [
    {
      label: "Open in Spotify",
      icon: <OpenInNew />,
      href: spotifyUrl("track", song, artist),
    },
  ];
  if (!isGuest && isPlayable(song.id)) {
    actions.unshift(
      {
        label: "Play",
        icon: <PlayArrow />,
        onSelect: () => dispatch(playTrack(song.id)),
      },
      {
        label: "Add to a playlist",
        icon: <PlaylistAdd />,
        onSelect: () =>
          dispatch(
            setPlaylistContext({ type: "specific", songIds: [song.id] }),
          ),
      },
    );
  }
  return <Menu label={`More for ${song.name}`} actions={actions} />;
}

interface SongRowProps extends Pick<
  ComponentProps<typeof EntityRow>,
  "rank" | "change" | "bar" | "leading" | "size" | "selection" | "current"
> {
  song: Named;
  images: SpotifyImage[] | null | undefined;
  artists?: Named[];
  album?: Named;
  /** Replaces the artists and the album. */
  detail?: ReactNode;
  trailing?: ReactNode;
}

/** A song in a list, with everything that one can do with it. */
export function SongRow({
  song,
  images,
  artists = [],
  album,
  detail,
  trailing,
  ...row
}: SongRowProps) {
  const dispatch = useAppDispatch();
  const isGuest = useIsGuest();
  const canPlay = !isGuest && isPlayable(song.id);
  return (
    <EntityRow
      name={song.name}
      images={images}
      to={`/song/${song.id}`}
      detail={
        detail ?? (
          <>
            {artists.map((artist, index) => (
              <Fragment key={artist.id}>
                {index > 0 && ", "}
                <Link to={`/artist/${artist.id}`}>{artist.name}</Link>
              </Fragment>
            ))}
            {album && (
              <>
                {" · "}
                <Link to={`/album/${album.id}`}>{album.name}</Link>
              </>
            )}
          </>
        )
      }
      onPlay={canPlay ? () => dispatch(playTrack(song.id)) : undefined}
      trailing={
        <>
          {trailing}
          {!row.selection && <SongMenu song={song} artist={artists[0]?.name} />}
        </>
      }
      {...row}
    />
  );
}
