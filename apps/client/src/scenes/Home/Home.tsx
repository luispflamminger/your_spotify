import { useSelector } from "react-redux";
import { Link } from "react-router-dom";

import { PageInterval } from "../../components/IntervalSelector/PageInterval";
import { api } from "../../services/apis/api";
import {
  selectRawIntervalDetail,
  selectUser,
} from "../../services/redux/modules/user/selector";
import {
  Artwork,
  Card,
  EmptyState,
  EntityList,
  EntityRow,
  ErrorState,
  formatCount,
  formatListening,
  formatRelative,
  LinkButton,
  Page,
  Reveal,
  Section,
  Skeleton,
  SkeletonRows,
  useQuery,
} from "../../ui";
import { RecapBanner } from "../Recap/RecapBanner";
import { DayClock } from "./DayClock";
import { ListeningHero } from "./ListeningHero";

import s from "./index.module.css";

const TOP_COUNT = 5;
const ALBUM_COUNT = 6;
const RECENT_COUNT = 8;

function greeting(hour: number) {
  if (hour < 5) {
    return "Still up";
  }
  return hour < 12
    ? "Good morning"
    : hour < 18
      ? "Good afternoon"
      : "Good evening";
}

const names = (artists: { name: string }[]) =>
  artists.map((artist) => artist.name).join(", ");

export default function Home() {
  const user = useSelector(selectUser);
  const { interval, unit } = useSelector(selectRawIntervalDetail);
  const { start, end } = interval;
  const range = `${start.getTime()}-${end.getTime()}`;

  const songs = useQuery(`songs-${range}`, () =>
    api.getBestSongs(start, end, TOP_COUNT, 0),
  );
  const artists = useQuery(`artists-${range}`, () =>
    api.getBestArtists(start, end, TOP_COUNT, 0),
  );
  const albums = useQuery(`albums-${range}`, () =>
    api.getBestAlbums(start, end, ALBUM_COUNT, 0),
  );
  const recent = useQuery("recent", () =>
    api.getTracks(new Date(0), new Date(), RECENT_COUNT, 0),
  );

  if (!user) {
    return null;
  }

  const byTime = user.settings.metricUsed === "duration";
  const amount = (item: { count: number; duration_ms: number }) =>
    byTime ? item.duration_ms : item.count;
  const amountText = (item: { count: number; duration_ms: number }) =>
    byTime ? formatListening(item.duration_ms) : `${formatCount(item.count)}×`;

  const nothingPlayed = artists.data?.length === 0;

  return (
    <Page
      title={`${greeting(new Date().getHours())}, ${user.username}`}
      actions={<PageInterval />}
      artwork={albums.data?.[0]?.album.images[0]?.url}>
      <RecapBanner />
      {nothingPlayed ? (
        <EmptyState title="Nothing played in this time range">
          Choose a longer range at the top. New plays appear here about ten
          minutes after you listen.
        </EmptyState>
      ) : (
        <>
          <ListeningHero interval={interval} unit={unit} />
          <div className={s.tops}>
            <Reveal>
              <Card
                title="Top songs"
                actions={
                  <LinkButton to="/top/songs" variant="ghost" size="sm">
                    See all
                  </LinkButton>
                }>
                {songs.error ? (
                  <ErrorState what="your songs" onRetry={songs.refetch} />
                ) : !songs.data ? (
                  <SkeletonRows count={TOP_COUNT} />
                ) : (
                  <EntityList ordered>
                    {songs.data.map((item, index) => (
                      <EntityRow
                        key={item.track.id}
                        rank={index + 1}
                        name={item.track.name}
                        images={item.album.images}
                        to={`/song/${item.track.id}`}
                        detail={
                          <Link to={`/artist/${item.artist.id}`}>
                            {item.artist.name}
                          </Link>
                        }
                        bar={amount(item) / amount(songs.data![0]!)}
                        trailing={amountText(item)}
                      />
                    ))}
                  </EntityList>
                )}
              </Card>
            </Reveal>
            <Reveal delay={0.05}>
              <Card
                title="Top artists"
                actions={
                  <LinkButton to="/top/artists" variant="ghost" size="sm">
                    See all
                  </LinkButton>
                }>
                {artists.error ? (
                  <ErrorState what="your artists" onRetry={artists.refetch} />
                ) : !artists.data ? (
                  <SkeletonRows count={TOP_COUNT} />
                ) : (
                  <EntityList ordered>
                    {artists.data.map((item, index) => (
                      <EntityRow
                        key={item.artist.id}
                        rank={index + 1}
                        name={item.artist.name}
                        images={item.artist.images}
                        round
                        to={`/artist/${item.artist.id}`}
                        detail={`${formatCount(item.differents)} different songs`}
                        bar={amount(item) / amount(artists.data![0]!)}
                        trailing={amountText(item)}
                      />
                    ))}
                  </EntityList>
                )}
              </Card>
            </Reveal>
          </div>

          <Section
            title="On heavy rotation"
            actions={
              <LinkButton to="/top/albums" variant="ghost" size="sm">
                All albums
              </LinkButton>
            }>
            <div className={s.albums}>
              {albums.data
                ? albums.data.map((item, index) => (
                    <Reveal key={item.album.id} delay={index * 0.04}>
                      <Link to={`/album/${item.album.id}`} className={s.album}>
                        <Artwork
                          images={item.album.images}
                          name={item.album.name}
                          size="fill"
                        />
                        <strong>{item.album.name}</strong>
                        <span>{item.artist.name}</span>
                      </Link>
                    </Reveal>
                  ))
                : Array.from({ length: ALBUM_COUNT }, (_, index) => (
                    <Skeleton key={index} height="auto" />
                  ))}
            </div>
          </Section>

          <DayClock interval={interval} />
        </>
      )}

      <Section
        title="Just played"
        actions={
          <LinkButton to="/history" variant="ghost" size="sm">
            Full history
          </LinkButton>
        }>
        {recent.error ? (
          <ErrorState what="your last plays" onRetry={recent.refetch} />
        ) : !recent.data ? (
          <SkeletonRows count={RECENT_COUNT} />
        ) : (
          <EntityList>
            {recent.data.map((item) => (
              <EntityRow
                key={item._id}
                name={item.track.name}
                images={item.track.full_album?.images}
                to={`/song/${item.track.id}`}
                detail={names(item.track.full_artists)}
                trailing={formatRelative(item.played_at)}
              />
            ))}
          </EntityList>
        )}
      </Section>
    </Page>
  );
}
