import { ComponentProps } from "react";
import { Link } from "react-router-dom";

import { SongRow } from "../../components/SongRow";
import { Metric, PlaySums } from "../../services/apis/api";
import {
  EntityRow,
  formatListening,
  formatPlural,
  formatShare,
} from "../../ui";
import { ChartItem, ChartKind, PAGES } from "./items";

import s from "./index.module.css";

export interface ChartEntry {
  item: ChartItem;
  rank: number;
  change: number | "new" | undefined;
}

interface ChartRowProps extends ChartEntry {
  kind: ChartKind;
  metric: Metric;
  /** The first of the chart, whose bar has the full width. */
  best: ChartItem;
  selection?: ComponentProps<typeof EntityRow>["selection"];
}

export const valueOf = (sums: PlaySums, metric: Metric) =>
  metric === "duration" ? sums.duration_ms : sums.count;

/** The value of the ranking first, then the other one and the share. */
export function Values({ item, metric }: { item: ChartItem; metric: Metric }) {
  const plays = formatPlural(item.count, "play");
  const time = formatListening(item.duration_ms);
  const all = valueOf(item.all, metric);
  return (
    <span className={s.values}>
      <strong>{metric === "duration" ? time : plays}</strong>
      <span>
        {metric === "duration" ? plays : time}
        <span className={s.share}>
          {all > 0 && ` · ${formatShare(valueOf(item, metric) / all)}`}
        </span>
      </span>
    </span>
  );
}

export function ItemDetail({
  kind,
  item,
}: {
  kind: ChartKind;
  item: ChartItem;
}) {
  if (kind === "artists") {
    return [
      formatPlural(item.differents, "song"),
      ...item.genres.slice(0, 2),
    ].join(" · ");
  }
  return (
    item.artist && (
      <Link to={`/artist/${item.artist.id}`}>{item.artist.name}</Link>
    )
  );
}

export function ChartRow({ kind, item, metric, best, ...row }: ChartRowProps) {
  const common = {
    ...row,
    bar: valueOf(item, metric) / valueOf(best, metric),
    trailing: <Values item={item} metric={metric} />,
  };
  return kind === "songs" ? (
    <SongRow
      {...common}
      song={item}
      images={item.images}
      artists={item.artist && [item.artist]}
      album={item.album}
    />
  ) : (
    <EntityRow
      {...common}
      name={item.name}
      images={item.images}
      to={`/${PAGES[kind]}/${item.id}`}
      round={kind === "artists"}
      detail={<ItemDetail kind={kind} item={item} />}
    />
  );
}
