import { useSelector } from "react-redux";

import { PageInterval } from "../../components/IntervalSelector/PageInterval";
import { SongRow } from "../../components/SongRow";
import { api } from "../../services/apis/api";
import { useIsGuest } from "../../services/hooks/hooks";
import {
  selectRawIntervalDetail,
  selectUser,
} from "../../services/redux/modules/user/selector";
import {
  Card,
  Cover,
  CoverGrid,
  EmptyState,
  EntityList,
  EntityRow,
  ErrorState,
  formatCount,
  formatListening,
  formatPlural,
  formatRelative,
  LinkButton,
  Page,
  Reveal,
  Section,
  Skeleton,
  SkeletonRows,
  useQuery,
} from "../../ui";
import { HomeTeaser as OnThisDay } from "../Insights/HomeTeaser";
import { HomeTeaser as RadarTeaser } from "../Radar/HomeTeaser";
import { RecapBanner } from "../Recap/RecapBanner";
import { DayClock } from "./DayClock";
import { ListeningHero } from "./ListeningHero";

import s from "./index.module.css";

const TOP_COUNT = 5;
const ALBUM_COUNT = 6;
const RECENT_COUNT = 8;

function greeting(hour: number) {
  // The day of a night worker is not over then.
  if (hour < 5) {
    return "Hello";
  }
  return hour < 12
    ? "Good morning"
    : hour < 18
      ? "Good afternoon"
      : "Good evening";
}

export default function Home() {
  const user = useSelector(selectUser);
  const isGuest = useIsGuest();
  const { interval, unit } = useSelector(selectRawIntervalDetail);
  const { start, end } = interval;
  const range = `${start.getTime()}-${end.getTime()}`;

  const songs = useQuery(`songs-${range}`, () =>
    api.getBestSongs({ start, end, nb: TOP_COUNT, offset: 0 }),
  );
  const artists = useQuery(`artists-${range}`, () =>
    api.getBestArtists({ start, end, nb: TOP_COUNT, offset: 0 }),
  );
  const albums = useQuery(`albums-${range}`, () =>
    api.getBestAlbums({ start, end, nb: ALBUM_COUNT, offset: 0 }),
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
      title={
        isGuest
          ? `The music of ${user.username}`
          : `${greeting(new Date().getHours())}, ${user.username}`
      }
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
          <ListeningHero
            interval={interval}
            unit={unit}
            firstListenedAt={user.firstListenedAt}
          />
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
                      <SongRow
                        key={item.track.id}
                        rank={index + 1}
                        song={item.track}
                        images={item.album.images}
                        artists={[item.artist]}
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
                        detail={formatPlural(item.differents, "different song")}
                        bar={amount(item) / amount(artists.data![0]!)}
                        trailing={amountText(item)}
                      />
                    ))}
                  </EntityList>
                )}
              </Card>
            </Reveal>
          </div>

          <RadarTeaser />

          <Section
            title="On heavy rotation"
            actions={
              <LinkButton to="/top/albums" variant="ghost" size="sm">
                All albums
              </LinkButton>
            }>
            {albums.error ? (
              <ErrorState what="your albums" onRetry={albums.refetch} />
            ) : (
              <CoverGrid>
                {albums.data
                  ? albums.data.map((item, index) => (
                      <Reveal key={item.album.id} delay={index * 0.04}>
                        <Cover
                          images={item.album.images}
                          name={item.album.name}
                          to={`/album/${item.album.id}`}
                          detail={item.artist.name}
                        />
                      </Reveal>
                    ))
                  : Array.from({ length: ALBUM_COUNT }, (_, index) => (
                      <Skeleton key={index} height={180} />
                    ))}
              </CoverGrid>
            )}
          </Section>

          <DayClock interval={interval} />
        </>
      )}

      <OnThisDay />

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
              <SongRow
                key={item._id}
                song={item.track}
                images={item.track.full_album?.images}
                artists={item.track.full_artists}
                trailing={formatRelative(item.played_at)}
              />
            ))}
          </EntityList>
        )}
      </Section>
    </Page>
  );
}
