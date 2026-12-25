import { ReactNode } from "react";
import { Link } from "react-router-dom";

import {
  libraryApi,
  LibraryOverview,
  LibrarySong,
} from "../../../services/apis/library";
import {
  Bars,
  CountUp,
  EntityList,
  EntityRow,
  ErrorState,
  formatCount,
  formatMonth,
  formatPlural,
  formatShare,
  Reveal,
  Section,
  Skeleton,
  SkeletonRows,
  useQuery,
} from "../../../ui";
import { artistNames } from "../links";

import s from "./Overview.module.css";

/** Shorter differences of the share say nothing. */
const SMALL_DIFFERENCE = 0.05;

/** `open` is the number of suggestions of "Care". */
export function Overview({ open }: { open: number | undefined }) {
  const { data, error, refetch } = useQuery(
    "library-overview",
    libraryApi.overview,
  );
  if (!data) {
    return error ? (
      <ErrorState what="your library" onRetry={refetch} />
    ) : (
      <>
        <Skeleton height={220} />
        <SkeletonRows count={6} />
      </>
    );
  }
  const { neverPlayedSince, oldestLikes, mostLikedArtists } = data;
  return (
    <>
      <Hero {...data} />
      <Facts data={data} open={open} />
      <div className={s.columns}>
        {neverPlayedSince.count > 0 && (
          <Reveal>
            <Section
              title="Liked and forgotten"
              description={`You never played ${formatPlural(neverPlayedSince.count, "song")} again after you liked ${neverPlayedSince.count === 1 ? "it" : "them"}. The oldest first.`}>
              <SongList songs={neverPlayedSince.tracks} />
            </Section>
          </Reveal>
        )}
        {mostLikedArtists.length > 0 && (
          <Reveal delay={0.05}>
            <Section
              title="Most liked artists"
              description="By the number of their songs that you like.">
              <EntityList ordered>
                {mostLikedArtists.map((artist, index) => (
                  <EntityRow
                    key={artist.id}
                    rank={index + 1}
                    name={artist.name}
                    images={artist.image}
                    round
                    to={`/artist/${artist.id}`}
                    bar={artist.count / mostLikedArtists[0]!.count}
                    trailing={formatPlural(artist.count, "song")}
                  />
                ))}
              </EntityList>
            </Section>
          </Reveal>
        )}
      </div>
      {oldestLikes.length > 0 && (
        <Reveal>
          <Section
            title="Where it began"
            description="The first songs that you liked and still have.">
            <SongList songs={oldestLikes} columns />
          </Section>
        </Reveal>
      )}
    </>
  );
}

function Hero({ counts, likesByMonth }: LibraryOverview) {
  return (
    <div className={s.hero}>
      <div>
        <p className={s.herovalue}>
          <CountUp value={counts.tracks} format={formatCount} />
          <span>liked {counts.tracks === 1 ? "song" : "songs"}</span>
        </p>
        <p className={s.counts}>
          {formatPlural(counts.albums, "saved album")},{" "}
          {formatPlural(counts.artists, "followed artist")} and{" "}
          {formatPlural(counts.playlists, "playlist")}, of which{" "}
          {counts.ownPlaylists} {counts.ownPlaylists === 1 ? "is" : "are"} yours
        </p>
      </div>
      {likesByMonth.length > 1 && (
        <div>
          <h2 className={s.charttitle}>New likes per month</h2>
          <Bars
            height={180}
            label="New likes per month"
            data={likesByMonth.map(({ month, count }) => {
              // Noon, so that no time zone moves the month.
              const date = `${month}-15T12:00:00Z`;
              return {
                key: month,
                value: count,
                label: month.endsWith("-01") ? month.slice(0, 4) : "",
                title: `${formatMonth(date)}: ${formatPlural(count, "song")}`,
              };
            })}
          />
        </div>
      )}
    </div>
  );
}

function Facts({
  data: { counts, listeningInLibrary, withoutPlaylist },
  open,
}: {
  data: LibraryOverview;
  open: number | undefined;
}) {
  const { allTime, lastYear } = listeningInLibrary;
  const share = lastYear ?? allTime;
  return (
    <div className={s.facts}>
      {share !== null && (
        <Fact value={formatShare(share)}>
          of your listening{lastYear !== null && " in the last 12 months"} was
          music from your library{compareShares(lastYear, allTime)}
        </Fact>
      )}
      {counts.tracks > 0 && (
        <Fact value={formatCount(withoutPlaylist)}>
          liked {withoutPlaylist === 1 ? "song is" : "songs are"} in none of
          your playlists, {formatShare(withoutPlaylist / counts.tracks)} of all
        </Fact>
      )}
      {open !== undefined && open > 0 && (
        <Fact value={formatCount(open)}>
          {open === 1 ? "suggestion waits" : "suggestions wait"} for you to
          bring songs, albums and artists together.{" "}
          <Link to="/library/care">Review</Link>
        </Fact>
      )}
    </div>
  );
}

function compareShares(lastYear: number | null, allTime: number | null) {
  if (
    lastYear === null ||
    allTime === null ||
    Math.abs(lastYear - allTime) < SMALL_DIFFERENCE
  ) {
    return "";
  }
  return `, ${lastYear < allTime ? "less" : "more"} than the ${formatShare(allTime)} of all time`;
}

function Fact({ value, children }: { value: string; children: ReactNode }) {
  return (
    <div className={s.fact}>
      <strong>{value}</strong>
      <p>{children}</p>
    </div>
  );
}

function SongList({
  songs,
  columns,
}: {
  songs: LibrarySong[];
  columns?: boolean;
}) {
  return (
    <div className={columns ? s.songcolumns : undefined}>
      <EntityList>
        {songs.map((song) => (
          <EntityRow
            key={song.id}
            name={song.name}
            images={song.image}
            to={`/song/${song.id}`}
            detail={artistNames(song.artists)}
            trailing={formatMonth(song.addedAt)}
          />
        ))}
      </EntityList>
    </div>
  );
}
