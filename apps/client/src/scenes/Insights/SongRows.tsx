import { ReactNode } from "react";
import { Link } from "react-router-dom";

import { InsightSong } from "../../services/apis/insights";
import { EntityList, EntityRow } from "../../ui";

/** Songs with their artist. Songs whose data is missing are left out. */
export function SongRows({
  songs,
  items,
  ordered,
}: {
  songs: Record<string, InsightSong>;
  items: {
    songId: string;
    key?: string;
    detail?: ReactNode;
    value?: ReactNode;
  }[];
  ordered?: boolean;
}) {
  return (
    <EntityList ordered={ordered}>
      {items.map(({ songId, key, detail, value }) => {
        const song = songs[songId];
        return (
          song && (
            <EntityRow
              key={key ?? songId}
              name={song.name}
              images={song.images}
              to={`/song/${song.id}`}
              detail={
                <>
                  <Link to={`/artist/${song.artistId}`}>{song.artistName}</Link>
                  {detail && <> · {detail}</>}
                </>
              }
              trailing={value}
            />
          )
        );
      })}
    </EntityList>
  );
}
