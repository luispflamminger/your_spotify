import { Refresh } from "@mui/icons-material";
import { useEffect, useState } from "react";

import {
  LearnedPlaylist,
  playlistsApi,
  SortingSettings,
} from "../../../services/apis/playlists";
import {
  Button,
  EmptyState,
  ErrorState,
  formatPlural,
  formatRelative,
  formatShare,
  Range,
  Section,
  SkeletonRows,
  useQuery,
} from "../../../ui";
import { PlaylistCard } from "./PlaylistCard";

import s from "./Learning.module.css";

const POLL_MS = 1500;
const GROUPS: {
  status: LearnedPlaylist["status"];
  title: string;
  description: string;
}[] = [
  {
    status: "ready",
    title: "The app understands these",
    description:
      "It hid songs from itself and guessed where they belong. For these playlists, the guesses were good.",
  },
  {
    status: "mixed",
    title: "Hard to tell",
    description:
      "In the tests, the app was often wrong here. Maybe a mood or an occasion connects the songs, and not the music. They are off, unless you want suggestions anyway.",
  },
  {
    status: "few-songs",
    title: "Too few songs",
    description: "The app needs at least 8 songs to learn what belongs here.",
  },
];

/** What the app learned about each playlist, and how well it does. */
export function Learning() {
  const { data, error, refetch, setData } = useQuery(
    "playlists-sorting",
    playlistsApi.sorting,
  );
  const [failed, setFailed] = useState(false);
  const updating = data?.updating ?? false;

  useEffect(() => {
    if (!updating) {
      return undefined;
    }
    const timer = setInterval(() => void refetch(), POLL_MS);
    return () => clearInterval(timer);
  }, [updating, refetch]);

  async function run(action: () => Promise<unknown>) {
    setFailed(false);
    try {
      await action();
    } catch {
      setFailed(true);
    }
    await refetch();
  }

  if (!data) {
    return error ? (
      <ErrorState what="your playlists" onRetry={refetch} />
    ) : (
      <SkeletonRows count={6} />
    );
  }
  const { playlists, settings } = data;
  const learnButton = (
    <Button
      icon={<Refresh />}
      busy={updating}
      variant={playlists.length === 0 ? "primary" : "secondary"}
      onClick={() => void run(playlistsApi.learnAgain)}>
      {playlists.length === 0 ? "Learn my playlists" : "Learn again"}
    </Button>
  );
  if (playlists.length === 0) {
    return (
      <EmptyState title="Nothing learned yet" action={learnButton}>
        The app looks at the playlists that you made yourself: their artists,
        genres and years, and what you play together. Nothing changes in
        Spotify.
      </EmptyState>
    );
  }
  const setMode = (playlist: LearnedPlaylist, mode: LearnedPlaylist["mode"]) =>
    run(async () => {
      setData((previous) => ({
        ...previous,
        playlists: previous.playlists.map((other) =>
          other.id === playlist.id ? { ...other, mode } : other,
        ),
      }));
      await playlistsApi.setMode(playlist.id, mode);
    });

  return (
    <>
      <Section
        title="How careful the app is"
        description={`Learned ${formatRelative(playlists[0]!.learnedAt)}, and again every day.`}
        actions={learnButton}>
        <Settings
          settings={settings}
          onChange={(change) =>
            void run(() => playlistsApi.updateSettings(change))
          }
        />
        {failed && (
          <p className={s.error} role="alert">
            Could not store the change. Try again.
          </p>
        )}
      </Section>
      {GROUPS.map(({ status, title, description }) => {
        const group = playlists
          .filter((playlist) => playlist.status === status)
          .sort((a, b) => b.songs - a.songs);
        return (
          group.length > 0 && (
            <Section
              key={status}
              title={title}
              description={`${description} ${formatPlural(group.length, "playlist")}.`}>
              <ul className={s.list}>
                {group.map((playlist) => (
                  <PlaylistCard
                    key={playlist.id}
                    playlist={playlist}
                    settings={settings}
                    onMode={(mode) => void setMode(playlist, mode)}
                  />
                ))}
              </ul>
            </Section>
          )
        );
      })}
    </>
  );
}

/** Stores a value when the slider rests, and not for each step. */
const STORE_AFTER_MS = 500;

function Settings({
  settings,
  onChange,
}: {
  settings: SortingSettings;
  onChange: (change: Partial<SortingSettings>) => void;
}) {
  const [draft, setDraft] = useState(settings);
  const [timer, setTimer] = useState<number>();

  function change(next: SortingSettings) {
    setDraft(next);
    clearTimeout(timer);
    setTimer(window.setTimeout(() => onChange(next), STORE_AFTER_MS));
  }

  return (
    <div className={s.settings}>
      <Range
        label="Suggest a playlist from"
        value={draft.suggestFrom}
        min={0.3}
        max={0.95}
        step={0.05}
        display={`${formatShare(draft.suggestFrom)} sure`}
        onChange={(suggestFrom) =>
          change({ suggestFrom, addFrom: Math.max(draft.addFrom, suggestFrom) })
        }
      />
      <Range
        label="Add without asking from"
        value={draft.addFrom}
        min={0.3}
        max={0.95}
        step={0.05}
        display={`${formatShare(draft.addFrom)} sure`}
        onChange={(addFrom) =>
          change({ addFrom, suggestFrom: Math.min(draft.suggestFrom, addFrom) })
        }
      />
    </div>
  );
}
