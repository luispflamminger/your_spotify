import { useState } from "react";

import { libraryApi, PlaylistHealth } from "../../../services/apis/library";
import {
  Chip,
  EmptyState,
  EntityList,
  EntityRow,
  ErrorState,
  formatPlural,
  formatRelative,
  formatShare,
  Section,
  Segmented,
  SkeletonRows,
  useQuery,
} from "../../../ui";
import { spotifyUrl } from "../links";

import s from "./Playlists.module.css";

const YEAR_MS = 365 * 24 * 60 * 60 * 1000;
/** From this part of its songs on, a playlist is "much like another". */
const SIMILAR_SHARE = 0.6;
const MIN_SHARED = 5;

const isStale = ({ total, lastPlayedAt }: PlaylistHealth) =>
  total > 0 &&
  (!lastPlayedAt || Date.now() - Date.parse(lastPlayedAt) > YEAR_MS);
const isSimilar = ({ mostSimilar }: PlaylistHealth) =>
  mostSimilar !== undefined &&
  mostSimilar.share >= SIMILAR_SHARE &&
  mostSimilar.shared >= MIN_SHARED;

const FILTERS = {
  stale: { label: "Not played for a year", test: isStale },
  duplicates: {
    label: "With songs twice",
    test: ({ duplicates }: PlaylistHealth) => duplicates > 0,
  },
  similar: { label: "Much like another", test: isSimilar },
  empty: { label: "Empty", test: ({ total }: PlaylistHealth) => total === 0 },
};
type Filter = keyof typeof FILTERS;

const time = (date: string | undefined) => (date ? Date.parse(date) : 0);

const ORDERS = {
  played: (a: PlaylistHealth, b: PlaylistHealth) =>
    b.playsOfYear - a.playsOfYear ||
    time(b.lastPlayedAt) - time(a.lastPlayedAt),
  changed: (a: PlaylistHealth, b: PlaylistHealth) =>
    time(b.lastAddedAt) - time(a.lastAddedAt),
  size: (a: PlaylistHealth, b: PlaylistHealth) => b.total - a.total,
};
type Order = keyof typeof ORDERS;

export function Playlists({ version }: { version: string | undefined }) {
  const { data, error, refetch } = useQuery(
    `library-playlists-${version}`,
    libraryApi.playlists,
  );
  const [filter, setFilter] = useState<Filter>();
  const [order, setOrder] = useState<Order>("played");

  if (!data) {
    return error ? (
      <ErrorState what="your playlists" onRetry={refetch} />
    ) : (
      <SkeletonRows count={8} />
    );
  }
  const filters = (Object.keys(FILTERS) as Filter[])
    .map((id) => ({
      id,
      label: FILTERS[id].label,
      count: data.playlists.filter(FILTERS[id].test).length,
    }))
    .filter(({ count }) => count > 0);
  const shown = data.playlists
    .filter(filter ? FILTERS[filter].test : () => true)
    .toSorted(ORDERS[order]);

  return (
    <Section
      title={`${formatPlural(data.playlists.length, "playlist")} at a glance`}
      description={
        data.unknown > 0
          ? `Your own playlists and those that you edit with others. Spotify does not tell apps which songs are in the ${formatPlural(data.unknown, "other playlist")} that you follow.`
          : "Your own playlists and those that you edit with others."
      }>
      <div className={s.controls}>
        <div className={s.filters}>
          {filters.map(({ id, label, count }) => (
            <Chip
              key={id}
              selected={filter === id}
              onClick={() => setFilter(filter === id ? undefined : id)}>
              {label} {count}
            </Chip>
          ))}
        </div>
        <Segmented
          label="Order"
          size="sm"
          value={order}
          options={[
            { value: "played", label: "Most played" },
            { value: "changed", label: "Last changed" },
            { value: "size", label: "Longest" },
          ]}
          onChange={setOrder}
        />
      </div>
      {shown.length === 0 ? (
        <EmptyState title="No playlists here">
          Playlists that you create in Spotify appear here after some minutes.
        </EmptyState>
      ) : (
        <EntityList>
          {shown.map((playlist) => (
            <PlaylistRow key={playlist.id} playlist={playlist} />
          ))}
        </EntityList>
      )}
    </Section>
  );
}

function PlaylistRow({ playlist }: { playlist: PlaylistHealth }) {
  const { id, name, image, total, liked, collaborative, own } = playlist;
  const findings = describeFindings(playlist);
  return (
    <EntityRow
      name={name}
      images={image}
      size={56}
      detail={
        <span className={s.detail}>
          {[
            formatPlural(total, "song"),
            ...(total > 0 ? [`${formatShare(liked / total)} liked`] : []),
            ...(collaborative || !own ? ["shared"] : []),
            ...(playlist.lastAddedAt
              ? [`last song added ${formatRelative(playlist.lastAddedAt)}`]
              : []),
          ].join(", ")}
          {findings && <span className={s.findings}>{findings}</span>}
        </span>
      }
      trailing={
        <span className={s.plays}>
          <span>
            {playlist.playsOfYear > 0
              ? formatPlural(playlist.playsOfYear, "play")
              : playlist.lastPlayedAt
                ? formatRelative(playlist.lastPlayedAt)
                : total > 0 && "Never played"}
          </span>
          <a
            href={spotifyUrl("playlist", id)}
            target="_blank"
            rel="noreferrer"
            aria-label={`Open ${name} in Spotify`}>
            Open
          </a>
        </span>
      }
    />
  );
}

function describeFindings(playlist: PlaylistHealth) {
  const { duplicates, mostSimilar, total } = playlist;
  return [
    ...(duplicates > 0
      ? [`${formatPlural(duplicates, "song")} in it more than once.`]
      : []),
    ...(mostSimilar && isSimilar(playlist)
      ? [
          mostSimilar.share === 1
            ? `All its songs are also in ${mostSimilar.name}.`
            : `${mostSimilar.shared} of its songs are also in ${mostSimilar.name}.`,
        ]
      : []),
    ...(total === 0 ? ["It has no songs."] : []),
  ].join(" ");
}
