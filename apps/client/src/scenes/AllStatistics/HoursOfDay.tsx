import { useState } from "react";

import { api, HourItems } from "../../services/apis/api";
import { DateFormatter } from "../../services/date";
import { Interval } from "../../services/intervals";
import {
  Bars,
  EntityList,
  EntityRow,
  formatCount,
  formatPlural,
  formatShare,
  Range,
  Section,
  Segmented,
  SkeletonRows,
  useQuery,
} from "../../ui";
import { ChartState, intervalKey } from "./ChartState";

import s from "./index.module.css";

const ITEM_COUNT = 5;
const HOURS = Array.from({ length: 24 }, (_, hour) => hour);

const KINDS = {
  songs: { label: "Songs", page: "song", load: api.getBestSongsOfHour },
  artists: { label: "Artists", page: "artist", load: api.getBestArtistsOfHour },
  albums: { label: "Albums", page: "album", load: api.getBestAlbumsOfHour },
};

type Kind = keyof typeof KINDS;

/** Plays per hour, and what the user plays in the chosen hour. */
export function HoursOfDay({ interval }: { interval: Interval }) {
  const [chosen, setChosen] = useState<number>();
  const key = intervalKey(interval);
  const query = useQuery(key, () =>
    api.timePerHourOfDay(interval.start, interval.end),
  );

  return (
    <Section
      title="Through the day"
      description="Choose an hour to see what you play at that time">
      <ChartState query={query} what="your hours" height={360}>
        {(entries) => {
          const counts = HOURS.map(
            (hour) => entries.find((entry) => entry._id === hour)?.count ?? 0,
          );
          const total = counts.reduce((sum, count) => sum + count, 0);
          const hour = chosen ?? counts.indexOf(Math.max(...counts));
          return (
            <div className={s.hours}>
              <div>
                <Bars
                  label="Plays per hour of the day"
                  height={220}
                  onSelect={(value) => setChosen(Number(value))}
                  data={HOURS.map((value) => ({
                    key: String(value),
                    label:
                      value % 6 === 0
                        ? DateFormatter.fromNumberToHour(value)
                        : "",
                    value: counts[value]!,
                    highlighted: value === hour,
                    title: `${DateFormatter.fromNumberToHour(value)}: ${formatPlural(counts[value]!, "play")}, ${formatShare(counts[value]! / total)}`,
                  }))}
                />
                <Range
                  label="Hour"
                  value={hour}
                  min={0}
                  max={23}
                  display={DateFormatter.fromNumberToHour(hour)}
                  onChange={setChosen}
                />
              </div>
              <BestOfHour interval={interval} hour={hour} />
            </div>
          );
        }}
      </ChartState>
    </Section>
  );
}

function BestOfHour({ interval, hour }: { interval: Interval; hour: number }) {
  const [kind, setKind] = useState<Kind>("songs");
  const { data, error } = useQuery(
    `${kind}-${intervalKey(interval)}`,
    async () => {
      const result = await KINDS[kind].load(interval.start, interval.end);
      return { data: { kind, hours: result.data } };
    },
  );
  const best = data?.hours.find((entry) => entry.hour === hour);

  return (
    <div>
      <div className={s.hourhead}>
        <h3>Around {DateFormatter.fromNumberToHour(hour)}</h3>
        <Segmented
          size="sm"
          label="What to show"
          value={kind}
          onChange={setKind}
          options={(Object.keys(KINDS) as Kind[]).map((value) => ({
            value,
            label: KINDS[value].label,
          }))}
        />
      </div>
      {error ? (
        <p>Could not load what you play at this hour.</p>
      ) : !data ? (
        <SkeletonRows count={ITEM_COUNT} />
      ) : !best ? (
        <p>You never listen at this hour.</p>
      ) : (
        <HourList kind={data.kind} best={best} />
      )}
    </div>
  );
}

function HourList({ kind, best }: { kind: Kind; best: HourItems[number] }) {
  const items = best.items.slice(0, ITEM_COUNT).flatMap(({ itemId, total }) => {
    const item = best.full_items[itemId];
    return item ? [{ ...item, total }] : [];
  });
  return (
    <EntityList ordered>
      {items.map((item, index) => (
        <EntityRow
          key={item.id}
          rank={index + 1}
          name={item.name}
          images={item.images}
          round={kind === "artists"}
          to={`/${KINDS[kind].page}/${item.id}`}
          bar={item.total / items[0]!.total}
          trailing={`${formatCount(item.total)}×`}
        />
      ))}
    </EntityList>
  );
}
