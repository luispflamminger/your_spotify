import { AlbumOutlined, DoneAll } from "@mui/icons-material";
import { useState } from "react";

import { JobProgress } from "../../components/JobProgress";
import { radarApi, Release, ReleasesPage } from "../../services/apis/radar";
import {
  Button,
  Chip,
  EmptyState,
  ErrorState,
  formatPlural,
  formatRelative,
  Section,
  Segmented,
  Skeleton,
  usePolling,
  useQuery,
} from "../../ui";
import { groupByWeek } from "./dates";
import { NoArtists } from "./NoArtists";
import { RadarPage } from "./RadarPage";
import { ReleaseCover } from "./ReleaseCover";
import { ReleaseDialog } from "./ReleaseDialog";
import { useMessage } from "./useMessage";

import s from "./releases.module.css";

type Days = "30" | "90" | "180";

const FILTERS = {
  all: { label: "All", has: () => true },
  new: { label: "New to me", has: ({ seen, listened }) => !seen && !listened },
  albums: { label: "Albums and EPs", has: ({ type }) => type !== "single" },
  singles: { label: "Singles", has: ({ type }) => type === "single" },
  features: { label: "Guest parts", has: ({ isFeature }) => isFeature },
} satisfies Record<string, { label: string; has: (r: Release) => boolean }>;
type Filter = keyof typeof FILTERS;

const POLL_MS = 10_000;

function describe({ progress: { done, total }, checkedAt }: ReleasesPage) {
  return done === 0 || done < total
    ? "New music by the artists that you play most."
    : `New music by ${formatPlural(total, "artist")}${checkedAt ? `, checked ${formatRelative(checkedAt)}` : ""}.`;
}

export function Releases() {
  const [days, setDays] = useState<Days>("30");
  const [filter, setFilter] = useState<Filter>("all");
  const [openId, setOpenId] = useState<string>();
  const showMessage = useMessage();
  const { data, error, loading, refetch, setData } = useQuery(
    `radar-releases-${days}`,
    () => radarApi.releases(Number(days)),
  );
  const checking =
    data !== undefined && data.progress.done < data.progress.total;
  const nobody = data?.progress.total === 0;
  usePolling(checking || nobody, refetch, POLL_MS);

  const change = (ids: string[], changes: Partial<Release>) =>
    setData((page) => ({
      ...page,
      releases: page.releases.map((release) =>
        ids.includes(release.id) ? { ...release, ...changes } : release,
      ),
    }));

  const markSeen = async (ids: string[]) => {
    change(ids, { seen: true });
    try {
      await radarApi.markReleases(ids, true);
    } catch {
      change(ids, { seen: false });
      showMessage("error", "Could not mark this as seen");
    }
  };

  const open = (release: Release) => {
    setOpenId(release.id);
    if (!release.seen) {
      void markSeen([release.id]);
    }
  };

  if (!data) {
    return (
      <RadarPage>
        {error ? (
          <ErrorState what="new releases" onRetry={refetch} />
        ) : (
          <div className={s.wall} role="status" aria-label="Loading">
            {Array.from({ length: 12 }, (_, index) => (
              <Skeleton key={index} height="auto" />
            ))}
          </div>
        )}
      </RadarPage>
    );
  }

  if (nobody) {
    return (
      <RadarPage description={describe(data)}>
        <NoArtists choosing={data.choosingArtists} />
      </RadarPage>
    );
  }
  if (checking && data.releases.length === 0) {
    return (
      <RadarPage description={describe(data)}>
        <EmptyState
          icon={<AlbumOutlined />}
          title="Looking for new releases"
          action={
            <JobProgress progress={data.progress} unit="artists checked" />
          }>
          Radar asks Deezer for the releases of each artist, your favourites
          first. What it finds appears here by itself. Later, it looks once a
          day.
        </EmptyState>
      </RadarPage>
    );
  }

  const shown = data.releases.filter(FILTERS[filter].has);
  const unseen = data.releases.filter(({ seen }) => !seen);
  const opened = data.releases.find(({ id }) => id === openId);
  return (
    <RadarPage
      description={describe(data)}
      artwork={shown.find(({ announced }) => !announced)?.images[0]?.url}
      actions={
        <Segmented<Days>
          label="Time range"
          value={days}
          onChange={setDays}
          options={[
            { value: "30", label: "30 days" },
            { value: "90", label: "3 months" },
            { value: "180", label: "6 months" },
          ]}
        />
      }>
      <div className={s.lists} aria-busy={loading && !checking}>
        <JobProgress progress={data.progress} unit="artists checked" />
        <div className={s.filters}>
          {(Object.keys(FILTERS) as Filter[]).map((name) => (
            <Chip
              key={name}
              selected={name === filter}
              onClick={() => setFilter(name)}>
              {FILTERS[name].label}
            </Chip>
          ))}
          {unseen.length > 0 && (
            <Button
              variant="ghost"
              size="sm"
              icon={<DoneAll />}
              onClick={() => markSeen(unseen.map(({ id }) => id))}>
              Mark all as seen
            </Button>
          )}
        </div>
        {shown.length === 0 && (
          <EmptyState
            icon={<AlbumOutlined />}
            title={
              data.releases.length === 0
                ? "No new releases found"
                : "Nothing for this filter"
            }>
            {data.releases.length === 0
              ? "Radar checks your artists once a day. Choose a longer time to see older releases."
              : "Choose another filter or a longer time."}
          </EmptyState>
        )}
      </div>
      {groupByWeek(shown).map(({ key, title, releases }) => (
        <Section key={key} title={title}>
          <div className={s.wall}>
            {releases.map((release) => (
              <ReleaseCover
                key={release.id}
                release={release}
                onOpen={() => open(release)}
              />
            ))}
          </div>
        </Section>
      ))}
      {opened && (
        <ReleaseDialog
          key={opened.id}
          release={opened}
          canSave={data.canSave}
          canAddToPlaylist={data.canAddToPlaylist}
          onClose={() => setOpenId(undefined)}
          onSaved={() => change([opened.id], { inLibrary: true })}
        />
      )}
    </RadarPage>
  );
}
