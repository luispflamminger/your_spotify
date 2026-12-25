import { InfoOutlined, PlaylistAdd } from "@mui/icons-material";
import { useSelector } from "react-redux";
import { useSearchParams } from "react-router-dom";

import { PageInterval } from "../../components/IntervalSelector/PageInterval";
import { DEFAULT_PLAYLIST_NB } from "../../components/PlaylistDialog";
import { SongRow } from "../../components/SongRow";
import { api } from "../../services/apis/api";
import { getRawIntervalDetail } from "../../services/intervals";
import { selectAccounts } from "../../services/redux/modules/admin/selector";
import { setPlaylistContext } from "../../services/redux/modules/playlist/reducer";
import { selectAffinityEnabled } from "../../services/redux/modules/settings/selector";
import {
  selectIntervalDetail,
  selectUser,
} from "../../services/redux/modules/user/selector";
import { useAppDispatch } from "../../services/redux/tools";
import { CollaborativeMode, SpotifyImage } from "../../services/types";
import {
  Button,
  Chip,
  EmptyState,
  EntityList,
  EntityRow,
  ErrorState,
  formatShare,
  Page,
  Section,
  Segmented,
  SkeletonRows,
  useQuery,
} from "../../ui";

import s from "./index.module.css";

const KINDS = ["songs", "artists", "albums"] as const;
type Kind = (typeof KINDS)[number];

const MODE_TEXT: Record<CollaborativeMode, string> = {
  [CollaborativeMode.MINIMA]:
    "Music that everybody plays. The person who plays it least decides the place.",
  [CollaborativeMode.AVERAGE]:
    "Music that is played most on average. A favourite of one person can be at the top.",
};

interface SharedItem {
  id: string;
  name: string;
  images: SpotifyImage[];
  artist?: { id: string; name: string };
  /** Share of all plays (0-1) per user ID. */
  shares: Record<string, number>;
}

export default function Affinity() {
  const dispatch = useAppDispatch();
  const user = useSelector(selectUser);
  const accounts = useSelector(selectAccounts);
  const enabled = useSelector(selectAffinityEnabled);
  const detail = useSelector(selectIntervalDetail);
  const [query, setQuery] = useSearchParams();

  const others = accounts.filter((account) => account.id !== user?._id);
  const chosen = others.filter((account) =>
    query.get("ids")?.split(",").includes(account.id),
  );
  const kind = KINDS.find((value) => value === query.get("type")) ?? "songs";
  const mode =
    query.get("mode") === CollaborativeMode.AVERAGE
      ? CollaborativeMode.AVERAGE
      : CollaborativeMode.MINIMA;

  const people = accounts.filter(
    (account) => account.id === user?._id || chosen.includes(account),
  );
  // "All time" starts with the first play of any of them.
  const { interval } = getRawIntervalDetail(
    detail,
    people.toSorted(
      (a, b) =>
        new Date(a.firstListenedAt).getTime() -
        new Date(b.firstListenedAt).getTime(),
    )[0],
  );
  const { start, end } = interval;
  const otherIds = chosen.map((account) => account.id);

  const { data, error, loading, refetch } = useQuery(
    chosen.length > 0
      ? [kind, mode, start.getTime(), end.getTime(), ...otherIds].join("-")
      : null,
    () => loadShared(kind, { otherIds, start, end, mode }),
  );

  function change(field: string, value: string) {
    query.set(field, value);
    setQuery(query, { replace: true });
  }

  if (!enabled) {
    return (
      <Page title="Affinity">
        <EmptyState title="Affinity is off on this server">
          An administrator can switch it on in the settings.
        </EmptyState>
      </Page>
    );
  }

  return (
    <Page
      title="Affinity"
      description="What you and others on this server have in common"
      actions={<PageInterval />}>
      <Section title="Compare with">
        {others.length === 0 ? (
          <p className={s.hint}>
            You are the only one on this server. Others can log in with their
            own Spotify account.
          </p>
        ) : (
          <div className={s.people}>
            {others.map((account) => (
              <Chip
                key={account.id}
                selected={chosen.includes(account)}
                onClick={() =>
                  change(
                    "ids",
                    (chosen.includes(account)
                      ? otherIds.filter((id) => id !== account.id)
                      : [...otherIds, account.id]
                    ).join(","),
                  )
                }>
                {account.username}
              </Chip>
            ))}
          </div>
        )}
      </Section>

      {chosen.length > 0 && (
        <Section>
          <div className={s.controls}>
            <Segmented
              label="What to compare"
              value={kind}
              onChange={(value) => change("type", value)}
              options={[
                { value: "songs", label: "Songs" },
                { value: "artists", label: "Artists" },
                { value: "albums", label: "Albums" },
              ]}
            />
            <Segmented
              label="How to rank"
              value={mode}
              onChange={(value) => change("mode", value)}
              options={[
                { value: CollaborativeMode.MINIMA, label: "Shared by all" },
                { value: CollaborativeMode.AVERAGE, label: "Best on average" },
              ]}
            />
            {kind === "songs" && data && data.length > 0 && (
              <Button
                icon={<PlaylistAdd />}
                onClick={() =>
                  dispatch(
                    setPlaylistContext({
                      type: "affinity",
                      interval: { start: start.getTime(), end: end.getTime() },
                      nb: DEFAULT_PLAYLIST_NB,
                      userIds: people.map((account) => account.id),
                      mode,
                    }),
                  )
                }>
                Make a playlist
              </Button>
            )}
          </div>
          <p className={s.hint}>
            <InfoOutlined /> {MODE_TEXT[mode]}
          </p>
          {error ? (
            <ErrorState what="the comparison" onRetry={refetch} />
          ) : !data ? (
            <SkeletonRows count={8} />
          ) : data.length === 0 ? (
            <EmptyState title="Nothing in common in this time range">
              Choose a longer range at the top.
            </EmptyState>
          ) : (
            <div aria-busy={loading}>
              <EntityList ordered>
                {data.map((item, index) => {
                  const row = {
                    rank: index + 1,
                    images: item.images,
                    trailing: <Shares item={item} people={people} />,
                  };
                  return kind === "songs" ? (
                    <SongRow
                      key={item.id}
                      {...row}
                      song={item}
                      artists={item.artist && [item.artist]}
                    />
                  ) : (
                    <EntityRow
                      key={item.id}
                      {...row}
                      name={item.name}
                      to={`/${kind === "artists" ? "artist" : "album"}/${item.id}`}
                      round={kind === "artists"}
                      detail={item.artist?.name}
                    />
                  );
                })}
              </EntityList>
            </div>
          )}
        </Section>
      )}
      {chosen.length === 0 && others.length > 0 && (
        <EmptyState title="Choose at least one person">
          Then you see the songs, artists and albums that you share.
        </EmptyState>
      )}
    </Page>
  );
}

/** Who enjoys it most, and the share of each person. */
function Shares({
  item,
  people,
}: {
  item: SharedItem;
  people: { id: string; username: string }[];
}) {
  const share = (id: string) => item.shares[id] ?? 0;
  const most = people.toSorted((a, b) => share(b.id) - share(a.id))[0];
  return (
    <span className={s.shares}>
      <span>
        Most enjoyed by <strong>{most?.username}</strong>
      </span>
      <span
        role="img"
        aria-label={people
          .map(
            (person) => `${person.username} ${formatShare(share(person.id))}`,
          )
          .join(", ")}
        title={people
          .map(
            (person) =>
              `${person.username}: ${formatShare(share(person.id))} of all plays`,
          )
          .join("\n")}>
        {people.map((person) => (
          <i
            key={person.id}
            style={{
              height: `${(share(person.id) / Math.max(share(most?.id ?? ""), Number.MIN_VALUE)) * 100}%`,
            }}
          />
        ))}
      </span>
    </span>
  );
}

async function loadShared(
  kind: Kind,
  params: Parameters<typeof api.collaborativeBestSongs>[0],
): Promise<{ data: SharedItem[] }> {
  const userShares = (item: object) =>
    Object.fromEntries(
      Object.entries(item).flatMap(([key, value]) =>
        key.startsWith("percent_")
          ? [[key.slice("percent_".length), value]]
          : [],
      ),
    );
  if (kind === "songs") {
    const { data } = await api.collaborativeBestSongs(params);
    return {
      data: data.map((item) => ({
        id: item.track.id,
        name: item.track.name,
        images: item.album.images,
        artist: item.artist,
        shares: userShares(item),
      })),
    };
  }
  if (kind === "artists") {
    const { data } = await api.collaborativeBestArtists(params);
    return {
      data: data.map((item) => ({
        id: item.artist.id,
        name: item.artist.name,
        images: item.artist.images,
        shares: userShares(item),
      })),
    };
  }
  const { data } = await api.collaborativeBestAlbums(params);
  return {
    data: data.map((item) => ({
      id: item.album.id,
      name: item.album.name,
      images: item.album.images,
      artist: item.artist,
      shares: userShares(item),
    })),
  };
}
