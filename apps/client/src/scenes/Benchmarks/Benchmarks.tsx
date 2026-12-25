import { PlayArrow } from "@mui/icons-material";
import { useState } from "react";
import { useSelector } from "react-redux";

import { PageInterval } from "../../components/IntervalSelector/PageInterval";
import { api } from "../../services/apis/api";
import { Interval } from "../../services/intervals";
import { getPreviousInterval } from "../../services/periods";
import { selectRawIntervalDetail } from "../../services/redux/modules/user/selector";
import { Timesplit } from "../../services/types";
import { Button, Page } from "../../ui";

import s from "./index.module.css";

const PER_PERIOD = {
  "Most played artists per period": api.mostListenedArtist,
  "Plays per period": api.songsPer,
  "Time per period": api.timePer,
  "Artists per song": api.featRatio,
  "Release years": api.albumDateRatio,
  "Different artists per period": api.differentArtistsPer,
};

const PER_INTERVAL = {
  "Plays per hour": api.timePerHourOfDay,
  "Best songs of each hour": api.getBestSongsOfHour,
  "Best albums of each hour": api.getBestAlbumsOfHour,
  "Best artists of each hour": api.getBestArtistsOfHour,
  "Longest sessions": api.getLongestSessions,
};

interface Benchmark {
  title: string;
  /** Loads what the request needs. This time does not count. */
  prepare?: () => Promise<string[]>;
  request: (ids: string[]) => Promise<unknown>;
}

function benchmarksOf({ start, end }: Interval): Benchmark[] {
  const top = { start, end, nb: 30, offset: 0 };
  const songIds = async () =>
    (await api.getBestSongs(top)).data.map((item) => item.track.id);
  const artistIds = async () =>
    (await api.getBestArtists(top)).data.map((item) => item.artist.id);
  const albumIds = async () =>
    (await api.getBestAlbums(top)).data.map((item) => item.album.id);

  return [
    {
      title: "History",
      request: () =>
        api.getHistory({ start, end, offset: 0, number: 50, timezone: "UTC" }),
    },
    ...Object.entries(PER_PERIOD).map(([title, request]) => ({
      title,
      request: () => request(start, end, Timesplit.all),
    })),
    ...Object.entries(PER_INTERVAL).map(([title, request]) => ({
      title,
      request: () => request(start, end),
    })),
    { title: "Top songs", request: () => api.getBestSongs(top) },
    { title: "Top artists", request: () => api.getBestArtists(top) },
    { title: "Top albums", request: () => api.getBestAlbums(top) },
    {
      title: "Ranks of the period before",
      prepare: songIds,
      request: (ids) =>
        api.getRanks({
          type: "track",
          ids,
          ...getPreviousInterval(start, end),
        }),
    },
    {
      title: "Artist page",
      prepare: artistIds,
      request: ([id = ""]) => api.getArtistStats(id),
    },
    {
      title: "Album page",
      prepare: albumIds,
      request: ([id = ""]) => api.getAlbumStats(id),
    },
    {
      title: "Song page",
      prepare: songIds,
      request: ([id = ""]) => api.getTrackStats(id),
    },
  ];
}

type Result = "running" | "failed" | number;

/** Measures the requests of the app. Not in the navigation: /benchmarks */
export default function Benchmarks() {
  const { interval } = useSelector(selectRawIntervalDetail);
  const [results, setResults] = useState<Record<string, Result>>({});
  const benchmarks = benchmarksOf(interval);

  async function run({ title, prepare, request }: Benchmark) {
    const report = (result: Result) =>
      setResults((previous) => ({ ...previous, [title]: result }));
    report("running");
    try {
      const ids = (await prepare?.()) ?? [];
      const start = performance.now();
      await request(ids);
      report(performance.now() - start);
    } catch (error) {
      console.error(error);
      report("failed");
    }
  }

  async function runAll() {
    // One after the other: requests at the same time would slow each other.
    for (const benchmark of benchmarks) {
      await run(benchmark);
    }
  }

  return (
    <Page
      title="Benchmarks"
      description="How long the server needs for each request in this time range"
      actions={
        <>
          <PageInterval />
          <Button variant="primary" onClick={runAll}>
            Run all
          </Button>
        </>
      }>
      <table className={s.table}>
        <thead>
          <tr>
            <th>Request</th>
            <th>Time</th>
            <th aria-label="Actions" />
          </tr>
        </thead>
        <tbody>
          {benchmarks.map((benchmark) => {
            const result = results[benchmark.title];
            return (
              <tr key={benchmark.title}>
                <th scope="row">{benchmark.title}</th>
                <td>
                  {typeof result === "number"
                    ? `${Math.round(result)} ms`
                    : result}
                </td>
                <td>
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={<PlayArrow />}
                    aria-label={`Run ${benchmark.title}`}
                    onClick={() => run(benchmark)}
                  />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Page>
  );
}
