import { useState } from "react";

import { api } from "../../services/apis/api";
import { Interval } from "../../services/intervals";
import {
  fillPeriods,
  formatPeriodShort,
  isLabelled,
} from "../../services/periods";
import {
  Bars,
  formatListening,
  formatPlural,
  Section,
  Segmented,
  useQuery,
} from "../../ui";
import { ChartState, intervalKey, periodName, periodTitle } from "./ChartState";

const VIEWS = {
  time: {
    label: "Time",
    title: "How long you listen",
    format: formatListening,
    load: api.timePer,
  },
  plays: {
    label: "Plays",
    title: "How many songs you play",
    format: (value: number) => formatPlural(value, "play"),
    load: api.songsPer,
  },
  artists: {
    label: "Artists",
    title: "How many different artists you play",
    format: (value: number) => formatPlural(value, "artist"),
    load: async (...params: Parameters<typeof api.differentArtistsPer>) => {
      const { data } = await api.differentArtistsPer(...params);
      return {
        data: data.map(({ _id, differents }) => ({ _id, count: differents })),
      };
    },
  },
};

type View = keyof typeof VIEWS;

export function OverTime({ interval }: { interval: Interval }) {
  const [view, setView] = useState<View>("time");
  const { title, format, load } = VIEWS[view];
  // The answer knows its view: while a new one loads, the old one stays.
  const query = useQuery(`${view}-${intervalKey(interval)}`, async () => {
    const { data } = await load(
      interval.start,
      interval.end,
      interval.timesplit,
    );
    return { data: data.map((entry) => ({ ...entry, format })) };
  });

  return (
    <Section
      title={title}
      description={`Per ${periodName(interval)}`}
      actions={
        <Segmented
          size="sm"
          label="Value"
          value={view}
          onChange={setView}
          options={(Object.keys(VIEWS) as View[]).map((value) => ({
            value,
            label: VIEWS[value].label,
          }))}
        />
      }>
      <ChartState query={query} what="this chart" height={250}>
        {(entries) => {
          const periods = fillPeriods(entries, interval);
          const most = Math.max(...entries.map((entry) => entry.count));
          const formatEntry = entries[0]!.format;
          return (
            <Bars
              label={title}
              height={220}
              data={periods.map(({ key, date, entry }, index) => {
                const value = entry?.count ?? 0;
                return {
                  key,
                  label: isLabelled(index, periods.length)
                    ? formatPeriodShort(date, interval.timesplit)
                    : "",
                  value,
                  highlighted: value === most,
                  title: `${periodTitle(date, interval)}: ${formatEntry(value)}`,
                };
              })}
            />
          );
        }}
      </ChartState>
    </Section>
  );
}
