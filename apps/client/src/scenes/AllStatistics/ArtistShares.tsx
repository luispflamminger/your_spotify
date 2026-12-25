import { useSelector } from "react-redux";

import { api } from "../../services/apis/api";
import { Interval } from "../../services/intervals";
import {
  fillPeriods,
  formatPeriodShort,
  isLabelled,
} from "../../services/periods";
import { selectStatMeasurement } from "../../services/redux/modules/user/selector";
import { DateId } from "../../services/types";
import { Section, StackedBars, useQuery } from "../../ui";
import { ChartState, intervalKey, periodName, periodTitle } from "./ChartState";

/** One colour each; more would not be distinguishable. */
const MAX_ARTISTS = 8;

interface PeriodShares {
  _id: DateId | null;
  total: number;
  artists: { id: string; name: string; value: number }[];
}

/** How the favourite artists share the listening of each period. */
export function ArtistShares({ interval }: { interval: Interval }) {
  const metric = useSelector(selectStatMeasurement);
  const { start, end, timesplit } = interval;
  const query = useQuery(`${metric}-${intervalKey(interval)}`, async () => {
    const [top, totals] = await Promise.all([
      api.mostListenedArtist(start, end, timesplit),
      metric === "duration"
        ? api.timePer(start, end, timesplit)
        : api.songsPer(start, end, timesplit),
    ]);
    const totalOf = new Map(
      totals.data.map(({ _id, count }) => [JSON.stringify(_id), count]),
    );
    return {
      data: top.data.map(
        (period): PeriodShares => ({
          _id: period._id,
          total: totalOf.get(JSON.stringify(period._id)) ?? 0,
          artists: period.artists.map(({ id, name }, index) => ({
            id,
            name,
            value: period.counts[index] ?? 0,
          })),
        }),
      ),
    };
  });

  return (
    <Section
      title="Who shares your time"
      description={`The part of your favourite artists in each ${periodName(interval)}`}>
      <ChartState query={query} what="your artists" height={320}>
        {(entries) => {
          const artists = favourites(entries);
          const periods = fillPeriods(entries, interval);
          return (
            <StackedBars
              label={`Share of the listening per artist and ${periodName(interval)}`}
              series={artists.map((artist) => artist.name)}
              data={periods.map(({ key, date, entry }, index) => ({
                key,
                label: isLabelled(index, periods.length)
                  ? formatPeriodShort(date, timesplit)
                  : "",
                title: periodTitle(date, interval),
                shares: artists.map(({ id }) => {
                  const value =
                    entry?.artists.find((artist) => artist.id === id)?.value ??
                    0;
                  return entry?.total ? value / entry.total : 0;
                }),
              }))}
            />
          );
        }}
      </ChartState>
    </Section>
  );
}

/** The artists with the largest sum over all periods. */
function favourites(entries: PeriodShares[]) {
  const sums = new Map<string, { id: string; name: string; value: number }>();
  for (const artist of entries.flatMap((entry) => entry.artists)) {
    const value = (sums.get(artist.id)?.value ?? 0) + artist.value;
    sums.set(artist.id, { ...artist, value });
  }
  return [...sums.values()]
    .sort((a, b) => b.value - a.value)
    .slice(0, MAX_ARTISTS);
}
