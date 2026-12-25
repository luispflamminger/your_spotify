import { PlayArrow } from "@mui/icons-material";
import { Link, useParams } from "react-router-dom";

import { EntityPage } from "../../components/EntityPage";
import { SongMenu } from "../../components/SongRow";
import { api, SongStats } from "../../services/apis/api";
import { useIsGuest } from "../../services/hooks/hooks";
import { playTrack } from "../../services/redux/modules/user/thunk";
import { useAppDispatch } from "../../services/redux/tools";
import { spotifyUrl } from "../../services/spotify";
import { Button, formatTrackLength } from "../../ui";

export default function Song() {
  const { id = "" } = useParams();
  const dispatch = useAppDispatch();
  const isGuest = useIsGuest();
  return (
    <EntityPage<SongStats>
      key={id}
      kind="song"
      id={id}
      load={() => api.getTrackStats(id)}
      loadRank={() => api.getTrackRank(id)}
      describe={({ track, artist, album }) => ({
        name: track.name,
        images: album?.images,
        spotifyUrl: spotifyUrl("track", track, artist?.name),
        description: (
          <>
            Song
            {artist && (
              <>
                {" by "}
                <Link to={`/artist/${artist.id}`}>{artist.name}</Link>
              </>
            )}
            {album && (
              <>
                {" · "}
                <Link to={`/album/${album.id}`}>{album.name}</Link>
              </>
            )}
            {track.duration_ms > 0 &&
              ` · ${formatTrackLength(track.duration_ms)}`}
          </>
        ),
        actions: !isGuest && !id.startsWith("local-") && (
          <>
            <Button
              variant="primary"
              icon={<PlayArrow />}
              onClick={() => dispatch(playTrack(id))}>
              Play
            </Button>
            <SongMenu song={track} artist={artist?.name} />
          </>
        ),
      })}>
      {() => null}
    </EntityPage>
  );
}
