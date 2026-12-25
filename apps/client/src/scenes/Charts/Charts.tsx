import { PlaylistAdd } from "@mui/icons-material";
import { useSelector } from "react-redux";
import { Navigate, useParams, useSearchParams } from "react-router-dom";

import { PageInterval } from "../../components/IntervalSelector/PageInterval";
import { DEFAULT_PLAYLIST_NB } from "../../components/PlaylistDialog";
import {
  SelectButton,
  SelectionBar,
  useSelection,
} from "../../components/Selection";
import { api, Metric } from "../../services/apis/api";
import { useIsGuest } from "../../services/hooks/hooks";
import { getPreviousInterval } from "../../services/periods";
import { setPlaylistContext } from "../../services/redux/modules/playlist/reducer";
import {
  selectRawIntervalDetail,
  selectStatMeasurement,
} from "../../services/redux/modules/user/selector";
import { useAppDispatch } from "../../services/redux/tools";
import {
  Button,
  EmptyState,
  EntityList,
  ErrorState,
  LoadMore,
  Page,
  Section,
  Segmented,
  Skeleton,
  SkeletonRows,
  TabLinks,
  usePages,
} from "../../ui";
import { ChartRow } from "./ChartRow";
import { ChartItem, ChartKind, loadChart, RANK_TYPES } from "./items";
import { Podium } from "./Podium";

import s from "./index.module.css";

const PAGE_SIZE = 50;
const PODIUM_SIZE = 3;

const TABS = [
  { to: "/top/songs", label: "Songs" },
  { to: "/top/artists", label: "Artists" },
  { to: "/top/albums", label: "Albums" },
];

const TITLES: Record<ChartKind, string> = {
  songs: "Top songs",
  artists: "Top artists",
  albums: "Top albums",
};

interface ChartPage {
  items: ChartItem[];
  /** Places in the period before. Missing if there is nothing to compare. */
  before: Record<string, number> | undefined;
}

export default function Charts() {
  const { kind } = useParams();
  return kind === "songs" || kind === "artists" || kind === "albums" ? (
    <Chart key={kind} kind={kind} />
  ) : (
    <Navigate to="/top/songs" replace />
  );
}

function Chart({ kind }: { kind: ChartKind }) {
  const dispatch = useAppDispatch();
  const isGuest = useIsGuest();
  const { interval, name } = useSelector(selectRawIntervalDetail);
  const usualMetric = useSelector(selectStatMeasurement);
  const [query, setQuery] = useSearchParams();
  const { start, end } = interval;

  const chosen = query.get("metric");
  const metric: Metric =
    chosen === "number" || chosen === "duration" ? chosen : usualMetric;
  // Nothing comes before "all time".
  const previous = name === "All" ? undefined : getPreviousInterval(start, end);

  const list = usePages<ChartPage>(
    `${metric}-${start.getTime()}-${end.getTime()}`,
    async (pages) => {
      const items = await loadChart(kind, {
        start,
        end,
        metric,
        nb: PAGE_SIZE,
        offset: pages.length * PAGE_SIZE,
      });
      const ranks =
        previous &&
        items.length > 0 &&
        // The chart is also useful without the comparison.
        (await api
          .getRanks({
            type: RANK_TYPES[kind],
            ids: items.map((item) => item.id),
            ...previous,
            metric,
          })
          .then(({ data }) => (data.total > 0 ? data.ranks : undefined))
          .catch(console.error));
      return { data: { items, before: ranks || undefined } };
    },
    (page) => page.items.length < PAGE_SIZE,
  );

  const entries = list.pages
    .flatMap((page) =>
      page.items.map((item) => ({ item, before: page.before })),
    )
    .map(({ item, before }, index) => ({
      item,
      rank: index + 1,
      change: before && changeOf(before[item.id], index + 1),
    }));
  const first = entries[0]?.item;
  const isFirstLoad = list.pages.length === 0;

  const selection = useSelection(
    kind === "songs"
      ? entries.map(({ item }) => ({ key: item.id, songId: item.id }))
      : [],
  );

  function chooseMetric(value: Metric) {
    query.set("metric", value);
    setQuery(query, { replace: true });
  }

  return (
    <Page
      title={TITLES[kind]}
      actions={<PageInterval />}
      artwork={first?.images[0]?.url}
      toolbar={
        <div className={s.toolbar}>
          <TabLinks
            label="Charts"
            tabs={TABS.map((tab) => ({
              ...tab,
              to: chosen ? `${tab.to}?metric=${chosen}` : tab.to,
            }))}
          />
          <Segmented
            size="sm"
            label="Ranking by"
            value={metric}
            onChange={chooseMetric}
            options={[
              { value: "number", label: "Plays" },
              { value: "duration", label: "Time" },
            ]}
          />
        </div>
      }>
      {isFirstLoad && list.error ? (
        <ErrorState what="your chart" onRetry={list.refetch} />
      ) : isFirstLoad ? (
        <>
          <Skeleton height={280} />
          <SkeletonRows count={8} />
        </>
      ) : !first ? (
        <EmptyState title="Nothing played in this time range">
          Choose a longer range at the top.
        </EmptyState>
      ) : (
        <div className={s.chart} aria-busy={list.loading}>
          {!selection.active && (
            <Podium
              kind={kind}
              metric={metric}
              entries={entries.slice(0, PODIUM_SIZE)}
            />
          )}
          <Section
            title={selection.active ? "Choose songs" : undefined}
            actions={
              kind === "songs" &&
              !isGuest && (
                <div className={s.actions}>
                  <SelectButton selection={selection} />
                  <Button
                    size="sm"
                    icon={<PlaylistAdd />}
                    onClick={() =>
                      dispatch(
                        setPlaylistContext({
                          type: "top",
                          nb: DEFAULT_PLAYLIST_NB,
                          interval: {
                            start: start.getTime(),
                            end: end.getTime(),
                          },
                          metric,
                        }),
                      )
                    }>
                    Make a playlist
                  </Button>
                </div>
              )
            }>
            <EntityList ordered>
              {entries
                .slice(selection.active ? 0 : PODIUM_SIZE)
                .map((entry) => (
                  <ChartRow
                    key={entry.item.id}
                    {...entry}
                    kind={kind}
                    metric={metric}
                    best={first}
                    selection={selection.of(entry.item.id)}
                  />
                ))}
            </EntityList>
            <LoadMore list={list} what={`more ${kind}`} />
          </Section>
        </div>
      )}
      <SelectionBar selection={selection} />
    </Page>
  );
}

function changeOf(before: number | undefined, now: number): number | "new" {
  return before === undefined ? "new" : before - now;
}
