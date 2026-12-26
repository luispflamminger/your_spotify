import { Add, Remove } from "@mui/icons-material";
import { ReactNode, useState } from "react";

import {
  GenresState,
  JobProgress,
  useGenresProgress,
} from "../../components/JobProgress";
import { GenreMap, GenreNode, insightsApi } from "../../services/apis/insights";
import {
  Bars,
  Button,
  EmptyState,
  EntityList,
  EntityRow,
  ErrorState,
  formatListening,
  formatPlural,
  Segmented,
  SkeletonRows,
  useQuery,
} from "../../ui";
import { DataList, Legend, OTHER_COLOR, useWidth } from "./chartTools";
import { addMonths, formatMonth } from "./dates";
import { FAMILY_LABELS, familyColor, hasOwnColor } from "./families";
import { MakePlaylist } from "./MakePlaylist";
import { SongRows } from "./SongRows";
import { usePanZoom } from "./usePanZoom";
import { Finding, ViewSkeleton } from "./View";

import s from "./Galaxy.module.css";

const RANGES = { all: "All time", year: "Last 12 months" };
type RangeName = keyof typeof RANGES;
/** With fewer genres, there is no map to see. */
const MIN_GENRES = 5;
const TOP_GENRES = 12;

function startOf(range: RangeName) {
  if (range === "all") {
    return undefined;
  }
  const start = new Date();
  start.setFullYear(start.getFullYear() - 1);
  return start;
}

export default function Galaxy() {
  const [range, setRange] = useState<RangeName>("all");
  const { data, error, loading, refetch } = useQuery(`genres-${range}`, () =>
    insightsApi.genreMap(startOf(range)),
  );
  const progress = useGenresProgress(refetch);
  if (error && !data) {
    return <ErrorState what="your genres" onRetry={refetch} />;
  }
  if (!data) {
    return <ViewSkeleton />;
  }
  if (data.nodes.length < MIN_GENRES && range === "all") {
    return (
      <GenresState progress={progress}>
        {({ withGenres, total }) => (
          <EmptyState title="Too few genres for a galaxy">
            The open music databases know genres of {withGenres} of your{" "}
            {formatPlural(total, "artist")}, and the map needs at least{" "}
            {MIN_GENRES} different ones. It appears when you play more kinds of
            music.
          </EmptyState>
        )}
      </GenresState>
    );
  }
  const controls = (
    <Segmented
      size="sm"
      label="Time"
      value={range}
      onChange={setRange}
      options={Object.entries(RANGES).map(([value, label]) => ({
        value: value as RangeName,
        label,
      }))}
    />
  );
  return (
    <div style={{ opacity: loading ? 0.6 : 1 }}>
      {progress && (
        <div className={s.progress}>
          <JobProgress progress={progress} unit="artists looked up" />
        </div>
      )}
      <Finding>
        {data.nodes.length > 0 ? (
          <GalaxyFinding map={data} />
        ) : (
          <>No known genres in this time.</>
        )}
      </Finding>
      <GenreSky map={data} range={range} controls={controls} />
    </div>
  );
}

function GalaxyFinding({ map }: { map: GenreMap }) {
  const [first, second] = map.nodes;
  const families = new Set(map.nodes.map((node) => node.family));
  return (
    <>
      <em>{first!.label}</em> is the brightest of your{" "}
      {formatPlural(map.nodes.length, "genre")}
      {second && <>, before {second.label}</>}. They belong to{" "}
      {formatPlural(families.size, "family", "families")}.
    </>
  );
}

function GenreSky({
  map,
  range,
  controls,
}: {
  map: GenreMap;
  range: RangeName;
  controls: ReactNode;
}) {
  const [box, width] = useWidth();
  const [selected, setSelected] = useState<string>();
  const [family, setFamily] = useState<string>();
  const genre =
    map.nodes.find((node) => node.genre === selected) ?? map.nodes[0];
  const families = Object.keys(FAMILY_LABELS).filter((name) =>
    map.nodes.some((node) => node.family === name),
  );
  const others = families.some((name) => !hasOwnColor(name));
  return (
    <div className={s.layout}>
      <div ref={box} className={s.sky}>
        {width > 0 && (
          <Stars
            map={map}
            width={width}
            selected={genre?.genre}
            family={family}
            controls={controls}
            onSelect={setSelected}
          />
        )}
        <Legend
          items={[
            ...families.filter(hasOwnColor).map((name) => ({
              color: familyColor(name),
              label: (
                <button
                  type="button"
                  className={s.family}
                  aria-pressed={family === name}
                  onClick={() => setFamily(family === name ? undefined : name)}>
                  {FAMILY_LABELS[name]}
                </button>
              ),
            })),
            ...(others ? [{ color: OTHER_COLOR, label: "Other" }] : []),
          ]}
        />
        <p className={s.note}>
          Large stars are genres with much listening time. Lines join genres
          that share artists, so related music is near.
        </p>
      </div>
      {genre && <GenreDetail node={genre} range={range} />}
      <ol className={s.top} aria-label="Most played genres">
        {map.nodes.slice(0, TOP_GENRES).map((node) => (
          <li key={node.genre}>
            <button
              type="button"
              aria-pressed={node.genre === genre?.genre}
              onClick={() => setSelected(node.genre)}>
              <i style={{ background: familyColor(node.family) }} />
              {node.label}
              <span>{formatListening(node.durationMs)}</span>
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}

const MAX_RADIUS = 30;
const HIT_RADIUS = 18;

function Stars({
  map,
  width,
  selected,
  family,
  controls,
  onSelect,
}: {
  map: GenreMap;
  width: number;
  selected?: string;
  family?: string;
  controls: ReactNode;
  onSelect: (genre: string) => void;
}) {
  const height = Math.round(Math.min(640, Math.max(420, width * 0.78)));
  const { ref, transform, zoomBy } = usePanZoom({ width, height, maxScale: 8 });
  const { k, x, y } = transform;
  const biggest = width < 600 ? MAX_RADIUS * 0.7 : MAX_RADIUS;
  const maxDuration = map.nodes[0]?.durationMs ?? 1;
  const margin = biggest + 12;
  // Stars grow slower than the distances, so zooming in makes room for names.
  const growth = Math.sqrt(k);
  const stars = map.nodes.map((node) => ({
    ...node,
    left: (margin + ((node.x + 1) / 2) * (width - 2 * margin)) * k + x,
    top: (margin + ((node.y + 1) / 2) * (height - 2 * margin)) * k + y,
    // The area says how much time, not the radius.
    radius:
      Math.max(2, Math.sqrt(node.durationMs / maxDuration) * biggest) * growth,
  }));
  const byGenre = new Map(stars.map((star) => [star.genre, star]));
  const neighbours = new Set(
    map.edges.flatMap(({ source, target }) =>
      source === selected ? [target] : target === selected ? [source] : [],
    ),
  );
  const isDimmed = (star: GenreNode) =>
    family !== undefined && star.family !== family;
  const labels = placeLabels(stars, width, selected);
  return (
    <figure className={s.stars}>
      <div className={s.controls}>
        {controls}
        <span className={s.zoom}>
          <Button
            size="sm"
            variant="ghost"
            icon={<Add />}
            aria-label="Zoom in"
            onClick={() => zoomBy(1.8)}
          />
          <Button
            size="sm"
            variant="ghost"
            icon={<Remove />}
            aria-label="Zoom out"
            onClick={() => zoomBy(1 / 1.8)}
          />
        </span>
      </div>
      <svg
        ref={ref}
        width={width}
        height={height}
        role="img"
        aria-label="Map of your genres. The list below has the largest ones.">
        {map.edges.map(({ source, target, weight }) => {
          const [a, b] = [byGenre.get(source)!, byGenre.get(target)!];
          const near = source === selected || target === selected;
          return (
            <line
              key={`${source}|${target}`}
              className={s.edge}
              data-near={near}
              x1={a.left}
              y1={a.top}
              x2={b.left}
              y2={b.top}
              strokeWidth={near ? 1.8 : 0.6 + weight}
            />
          );
        })}
        {stars.map((star) => (
          <g
            key={star.genre}
            className={s.star}
            opacity={isDimmed(star) ? 0.15 : 1}
            onClick={() => onSelect(star.genre)}>
            <circle
              cx={star.left}
              cy={star.top}
              r={star.radius}
              data-selected={star.genre === selected}
              style={{ fill: familyColor(star.family) }}
            />
            <circle
              className={s.hit}
              cx={star.left}
              cy={star.top}
              r={Math.max(HIT_RADIUS, star.radius)}>
              <title>{`${star.label}: ${formatListening(star.durationMs)}`}</title>
            </circle>
          </g>
        ))}
        {labels.map((star) => (
          <text
            key={star.genre}
            className={s.label}
            x={star.labelX}
            y={star.labelY}
            opacity={isDimmed(star) ? 0.2 : 1}
            data-strong={star.genre === selected || neighbours.has(star.genre)}>
            {star.label}
          </text>
        ))}
      </svg>
      <DataList
        label="Genres"
        rows={map.nodes.map(
          ({ label, durationMs, artists }) =>
            `${label}: ${formatListening(durationMs)}, ${formatPlural(artists, "artist")}`,
        )}
      />
    </figure>
  );
}

const LETTER_WIDTH = 6.9;
const LINE_HEIGHT = 15;

/** Names in the order of the size, each one only where it covers no other. */
function placeLabels<
  Star extends GenreNode & { left: number; top: number; radius: number },
>(stars: Star[], width: number, selected?: string) {
  const placed: (Star & { labelX: number; labelY: number; half: number })[] =
    [];
  const order = [...stars].sort(
    (a, b) => Number(b.genre === selected) - Number(a.genre === selected),
  );
  for (const star of order) {
    const half = (star.label.length * LETTER_WIDTH) / 2;
    const label = {
      ...star,
      half,
      // At the edge, the name moves inwards, but not away from its star.
      labelX:
        star.left < 0 || star.left > width
          ? star.left
          : Math.min(width - half, Math.max(half, star.left)),
      labelY:
        star.radius > half + 2
          ? star.top
          : star.top + star.radius + LINE_HEIGHT * 0.75,
    };
    const free = placed.every(
      (other) =>
        Math.abs(other.labelX - label.labelX) > other.half + half + 4 ||
        Math.abs(other.labelY - label.labelY) > LINE_HEIGHT,
    );
    const onStar = stars.some(
      (other) =>
        other.genre !== star.genre &&
        other.radius > star.radius &&
        Math.abs(other.top - label.labelY) < other.radius &&
        Math.abs(other.left - label.labelX) < other.radius,
    );
    if (free && !onStar) {
      placed.push(label);
    }
  }
  return placed;
}

function GenreDetail({ node, range }: { node: GenreNode; range: RangeName }) {
  const { data, error, loading, refetch } = useQuery(
    `genre-${node.genre}-${range}`,
    () => insightsApi.genre(node.genre, startOf(range)),
  );
  const quarters = data ? fillQuarters(data.quarters) : [];
  const peak = Math.max(...quarters.map(({ ms }) => ms));
  return (
    <aside className={s.detail} aria-live="polite">
      <span className={s.familyname}>
        <i style={{ background: familyColor(node.family) }} />
        {FAMILY_LABELS[node.family] ?? node.family}
      </span>
      <h2>{node.label}</h2>
      <p>
        {formatListening(node.durationMs)} of music by{" "}
        {formatPlural(node.artists, "artist")}
      </p>
      {error && !loading ? (
        <ErrorState what="this genre" onRetry={refetch} />
      ) : !data ? (
        <SkeletonRows count={6} />
      ) : (
        <div className={s.detailparts} style={{ opacity: loading ? 0.5 : 1 }}>
          <MakePlaylist songIds={data.songIds} primary />
          {quarters.length > 1 && (
            <div>
              <Bars
                label={`Listening time with ${node.label} per quarter`}
                height={72}
                data={quarters.map(({ quarter, ms }) => ({
                  key: quarter,
                  value: ms,
                  highlighted: ms === peak,
                  title: `${formatMonth(quarter)} – ${formatMonth(addMonths(quarter, 2))}: ${formatListening(ms)}`,
                }))}
              />
              <div className={s.span} aria-hidden>
                <span>{formatMonth(quarters[0]!.quarter)}</span>
                <span>
                  {formatMonth(addMonths(quarters.at(-1)!.quarter, 2))}
                </span>
              </div>
            </div>
          )}
          <div>
            <h3>Artists</h3>
            <EntityList ordered>
              {data.topArtists.slice(0, 5).map(({ artistId, ms }) => {
                const artist = data.artists[artistId];
                return (
                  artist && (
                    <EntityRow
                      key={artistId}
                      name={artist.name}
                      images={artist.images}
                      round
                      size={40}
                      to={`/artist/${artistId}`}
                      trailing={formatListening(ms)}
                    />
                  )
                );
              })}
            </EntityList>
          </div>
          <div>
            <h3>Songs</h3>
            <SongRows
              songs={data.songs}
              items={data.songIds.slice(0, 5).map((songId) => ({ songId }))}
            />
          </div>
        </div>
      )}
    </aside>
  );
}

/** Adds the quarters without music, so that the time axis has no jumps. */
function fillQuarters(quarters: { quarter: string; ms: number }[]) {
  const byKey = new Map(quarters.map(({ quarter, ms }) => [quarter, ms]));
  const last = quarters.at(-1)?.quarter;
  const filled: { quarter: string; ms: number }[] = [];
  let next = quarters[0]?.quarter;
  while (next && last && next <= last) {
    filled.push({ quarter: next, ms: byKey.get(next) ?? 0 });
    next = addMonths(next, 3);
  }
  return filled;
}
