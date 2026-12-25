import {
  PlaylistAdd,
  VisibilityOffOutlined,
  VisibilityOutlined,
} from "@mui/icons-material";
import { useState } from "react";
import { useSelector } from "react-redux";
import { useParams } from "react-router-dom";

import { EntityPage } from "../../components/EntityPage";
import { HideArtistDialog } from "../../components/HideArtistDialog";
import { SongRow } from "../../components/SongRow";
import { api, ArtistStats } from "../../services/apis/api";
import { genresApi } from "../../services/apis/genres";
import { useIsGuest } from "../../services/hooks/hooks";
import { setPlaylistContext } from "../../services/redux/modules/playlist/reducer";
import { selectBlacklistedArtists } from "../../services/redux/modules/user/selector";
import { useAppDispatch } from "../../services/redux/tools";
import { spotifyUrl } from "../../services/spotify";
import {
  Button,
  Chip,
  Cover,
  CoverGrid,
  EntityList,
  formatCount,
  formatPlural,
  Menu,
  Section,
  useQuery,
} from "../../ui";
import { ArtistTeaser } from "../Radar/HomeTeaser";
import { SimilarArtists } from "./SimilarArtists";

import s from "./index.module.css";

const PLAYLIST_SIZE = 10;
const MAX_GENRES = 4;

export default function Artist() {
  const { id = "" } = useParams();
  const dispatch = useAppDispatch();
  const isGuest = useIsGuest();
  const isHidden = useSelector(selectBlacklistedArtists).includes(id);
  const [asked, setAsked] = useState<{ id: string; name: string }>();
  // Only some servers know genres and similar artists.
  const genres = useQuery(`genres-${id}`, () => genresApi.ofArtist(id));

  function genreNames({ artist }: ArtistStats) {
    return genres.data?.genres.length
      ? genres.data.genres.map(({ label }) => label)
      : artist.genres;
  }

  return (
    <>
      <EntityPage<ArtistStats>
        key={id}
        kind="artist"
        id={id}
        load={() => api.getArtistStats(id)}
        loadRank={() => api.getArtistRank(id)}
        describe={(stats) => ({
          name: stats.artist.name,
          images: stats.artist.images,
          spotifyUrl: spotifyUrl("artist", stats.artist),
          description: (
            <span className={s.description}>
              {isHidden
                ? "Artist, hidden from your statistics"
                : `Artist · ${formatPlural(stats.total.songs, "song")} played`}
              {genreNames(stats)
                .slice(0, MAX_GENRES)
                .map((name) => (
                  <Chip key={name}>{name}</Chip>
                ))}
            </span>
          ),
          actions: !isGuest && (
            <>
              <Button
                icon={<PlaylistAdd />}
                onClick={() =>
                  dispatch(
                    setPlaylistContext({
                      type: "top-artist",
                      nb: PLAYLIST_SIZE,
                      artistId: id,
                    }),
                  )
                }>
                Make a playlist
              </Button>
              <Menu
                label="More"
                size="md"
                actions={[
                  {
                    label: isHidden ? "Show in statistics" : "Hide artist",
                    icon: isHidden ? (
                      <VisibilityOutlined />
                    ) : (
                      <VisibilityOffOutlined />
                    ),
                    onSelect: () => setAsked(stats.artist),
                  },
                ]}
              />
            </>
          ),
        })}>
        {(stats) => (
          <>
            <ArtistTeaser id={id} />
            <Section title="Your top songs">
              <EntityList ordered>
                {stats.mostListened.map((item, index) => (
                  <SongRow
                    key={item.track.id}
                    rank={index + 1}
                    song={item.track}
                    images={item.track.album.images}
                    detail={item.track.album.name}
                    bar={item.count / stats.mostListened[0]!.count}
                    trailing={`${formatCount(item.count)}×`}
                  />
                ))}
              </EntityList>
            </Section>
            <Section title="Your top albums">
              <CoverGrid>
                {stats.albumMostListened.map((item) => (
                  <Cover
                    key={item.album.id}
                    images={item.album.images}
                    name={item.album.name}
                    to={`/album/${item.album.id}`}
                    detail={formatPlural(item.count, "play")}
                  />
                ))}
              </CoverGrid>
            </Section>
            {genres.data && <SimilarArtists artists={genres.data.similar} />}
          </>
        )}
      </EntityPage>
      <HideArtistDialog artist={asked} onClose={() => setAsked(undefined)} />
    </>
  );
}
