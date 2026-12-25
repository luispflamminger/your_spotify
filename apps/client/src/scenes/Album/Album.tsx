import { Fragment } from "react";
import { Link, useParams } from "react-router-dom";

import { EntityPage } from "../../components/EntityPage";
import { SongRow } from "../../components/SongRow";
import { AlbumStats, api } from "../../services/apis/api";
import { spotifyUrl } from "../../services/spotify";
import {
  EntityList,
  formatCount,
  formatListening,
  formatTrackLength,
  Section,
} from "../../ui";

/** Provisional albums from an import have no release date. */
const yearOf = (date: string | undefined) => date?.slice(0, 4);

function ByArtists({ artists }: { artists: AlbumStats["artists"] }) {
  return artists.map((artist, index) => (
    <Fragment key={artist.id}>
      {index > 0 && ", "}
      <Link to={`/artist/${artist.id}`}>{artist.name}</Link>
    </Fragment>
  ));
}

export default function Album() {
  const { id = "" } = useParams();
  return (
    <EntityPage<AlbumStats>
      key={id}
      kind="album"
      id={id}
      load={() => api.getAlbumStats(id)}
      loadRank={() => api.getAlbumRank(id)}
      describe={({ album, artists }) => ({
        name: album.name,
        images: album.images,
        spotifyUrl: spotifyUrl("album", album, artists[0]?.name),
        description: (
          <>
            Album by <ByArtists artists={artists} />
            {yearOf(album.release_date) && ` · ${yearOf(album.release_date)}`}
          </>
        ),
      })}>
      {({ tracks }) => (
        <Section
          title={
            tracks.length === 1
              ? "The song you play"
              : `The ${tracks.length} songs you play`
          }
          description={`${formatListening(tracks.reduce((sum, { track }) => sum + track.duration_ms, 0))} of music`}>
          <EntityList ordered>
            {tracks.map((item, index) => (
              <SongRow
                key={item.track.id}
                rank={index + 1}
                song={item.track}
                images={item.track.album.images}
                detail={formatTrackLength(item.track.duration_ms)}
                bar={item.count / tracks[0]!.count}
                trailing={`${formatCount(item.count)}×`}
              />
            ))}
          </EntityList>
        </Section>
      )}
    </EntityPage>
  );
}
