import { AutoAwesome } from "@mui/icons-material";
import { Link } from "react-router-dom";

import {
  GenresState,
  JobProgress,
  useGenresProgress,
} from "../../../components/JobProgress";
import { playlistsApi, SmartPlaylist } from "../../../services/apis/playlists";
import {
  EmptyState,
  ErrorState,
  formatPlural,
  formatRelative,
  LinkButton,
  Section,
  Skeleton,
  useQuery,
} from "../../../ui";
import { Collage } from "../Collage";
import { RuleBuilderState } from "../RuleBuilder/RuleBuilder";

import s from "./Overview.module.css";

function statusOf(playlist: SmartPlaylist) {
  if (playlist.detached) {
    return "Deleted in Spotify";
  }
  if (playlist.lastError) {
    return "The last update failed";
  }
  if (!playlist.autoUpdate) {
    return "Does not change";
  }
  return playlist.refreshedAt
    ? `Updated ${formatRelative(playlist.refreshedAt)}`
    : "Updates every day";
}

function LoadingGrid() {
  return (
    <div className={s.grid} role="status" aria-label="Loading">
      {Array.from({ length: 6 }, (_, index) => (
        <div key={index} className={s.placeholder}>
          <Skeleton height="100%" />
        </div>
      ))}
    </div>
  );
}

/** The playlists that the app made, and genres to start with. */
export function Overview() {
  const playlists = useQuery("smart-playlists", playlistsApi.list);
  const genres = useQuery("playlists-genres", playlistsApi.genres);
  const progress = useGenresProgress(genres.refetch);

  return (
    <>
      <Section title="Made with this app">
        {playlists.data ? (
          playlists.data.length > 0 ? (
            <div className={s.grid}>
              {playlists.data.map((playlist) => (
                <Link
                  key={playlist.id}
                  className={s.tile}
                  to={`/playlists/smart/${playlist.id}`}>
                  <Collage images={playlist.images} name={playlist.name} />
                  <strong>{playlist.name}</strong>
                  <span>{formatPlural(playlist.songs, "song")}</span>
                  <span className={playlist.lastError ? s.problem : undefined}>
                    {statusOf(playlist)}
                  </span>
                </Link>
              ))}
            </div>
          ) : (
            <EmptyState
              title="No playlist yet"
              action={
                <LinkButton to="/playlists/mix" icon={<AutoAwesome />}>
                  Make a mix
                </LinkButton>
              }>
              Pick a song you love, and the app finds what belongs next to it.
            </EmptyState>
          )
        ) : playlists.error ? (
          <ErrorState what="your playlists" onRetry={playlists.refetch} />
        ) : (
          <LoadingGrid />
        )}
      </Section>
      <Section
        title="Genres in your liked songs"
        description="Each one can become a playlist that grows with every new like. Open one to see and change its songs first.">
        {genres.data ? (
          genres.data.suggestions.length > 0 ? (
            <>
              {progress && (
                <JobProgress progress={progress} unit="artists looked up" />
              )}
              <div className={s.grid}>
                {genres.data.suggestions.map(
                  ({ name, definition, total, images }) => (
                    <Link
                      key={name}
                      className={s.tile}
                      to="/playlists/rules"
                      state={{ name, definition } satisfies RuleBuilderState}>
                      <Collage images={images} name={name} />
                      <strong>{name}</strong>
                      <span>{formatPlural(total, "song")}</span>
                    </Link>
                  ),
                )}
              </div>
            </>
          ) : (
            <GenresState progress={progress}>
              {() => (
                <EmptyState title="No genre has enough songs yet">
                  A genre appears here when you have liked about 15 songs of it.
                </EmptyState>
              )}
            </GenresState>
          )
        ) : genres.error ? (
          <ErrorState what="your genres" onRetry={genres.refetch} />
        ) : (
          <LoadingGrid />
        )}
      </Section>
    </>
  );
}
