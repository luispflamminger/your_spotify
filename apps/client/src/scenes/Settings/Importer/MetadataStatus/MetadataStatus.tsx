import { useEffect } from "react";

import Text from "../../../../components/Text";
import {
  MetadataStatus as Status,
  metadataApi,
} from "../../../../services/apis/metadata";
import {
  ErrorState,
  formatCount,
  formatPlural,
  formatRelative,
  Meter,
  Skeleton,
  useQuery,
} from "../../../../ui";

import s from "./index.module.css";

const REFRESH_MS = 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

const songsToLookUp = ({ tracks }: Status) =>
  tracks.provisional - tracks.unavailable;

/** When all songs are looked up, for example "in 2 months". */
function getEnd(status: Status) {
  const days = songsToLookUp(status) / status.lookups.perDay;
  return formatRelative(new Date(Date.now() + Math.max(days, 1) * DAY_MS));
}

function LookupStatus({ status }: { status: Status }) {
  const { lookups, quotaBlockedUntil } = status;
  if (quotaBlockedUntil && new Date(quotaBlockedUntil).getTime() > Date.now()) {
    return (
      <p>
        Spotify allows no more lookups at the moment. They continue{" "}
        {formatRelative(quotaBlockedUntil)}.
      </p>
    );
  }
  return (
    <p>
      {formatCount(lookups.lastDay)} of at most {formatCount(lookups.perDay)}{" "}
      songs were looked up in the last 24 hours.
    </p>
  );
}

interface MetadataStatusProps {
  /** An import that ends changes the numbers. */
  importRunning: boolean;
}

/** Shows how far the details of imported music are, see the metadata job. */
export default function MetadataStatus({ importRunning }: MetadataStatusProps) {
  const { data, error, refetch } = useQuery(
    `metadata-status-${importRunning}`,
    metadataApi.status,
  );

  useEffect(() => {
    const timer = setInterval(refetch, REFRESH_MS);
    return () => clearInterval(timer);
  }, [refetch]);

  if (!data) {
    return error ? (
      <ErrorState what="the music details" onRetry={refetch} />
    ) : (
      <Skeleton height={180} />
    );
  }

  const { plays, tracks, albums, artists } = data;
  if (tracks.provisional === 0 || plays.total === 0) {
    return null;
  }
  const remaining = songsToLookUp(data);

  return (
    <section className={s.root}>
      <Text element="h3" size="big">
        Music details
      </Text>
      <p>
        All your plays are stored and counted. Real albums, release dates and
        song lengths for imported music come from Spotify, which limits how many
        songs can be looked up each day. The music you hear most comes first.
      </p>
      <div className={s.meters}>
        <Meter
          label="Plays with a known artist"
          share={plays.withArtist / plays.total}
        />
        <Meter
          label="Plays with a known album"
          share={plays.withAlbum / plays.total}
        />
        <Meter
          label="Plays with a complete song"
          share={plays.complete / plays.total}
        />
      </div>
      <div className={s.notes}>
        {remaining > 0 && (
          <>
            <LookupStatus status={data} />
            <p>
              {formatPlural(remaining, "song")} left, so the last one is
              complete {getEnd(data)}.
            </p>
          </>
        )}
        {tracks.unavailable > 0 && (
          <p>
            {formatPlural(tracks.unavailable, "song")} not on Spotify any more,
            shown with the names from your files.
          </p>
        )}
        {(albums.withoutImage > 0 || artists.withoutImage > 0) && (
          <p>
            Pictures are still missing for{" "}
            {formatPlural(albums.withoutImage, "album")} and{" "}
            {formatPlural(artists.withoutImage, "artist")}. The server adds some
            every hour.
          </p>
        )}
      </div>
    </section>
  );
}
