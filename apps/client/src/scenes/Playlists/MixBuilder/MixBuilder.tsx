import { Casino, SaveAlt } from "@mui/icons-material";
import { useState } from "react";
import { useLocation } from "react-router-dom";

import {
  MixDefinition,
  SmartPlaylistInput,
} from "../../../services/apis/playlists";
import {
  Button,
  EmptyState,
  ErrorState,
  formatListening,
  formatPlural,
  LinkButton,
  Page,
  Range,
  SkeletonRows,
  Switch,
} from "../../../ui";
import { SaveDialog } from "../SaveDialog";
import { SongList } from "../SongList";
import { usePreview } from "../usePreview";
import { Seed, SeedPicker } from "./SeedPicker";

import s from "../Builder.module.css";

const NOVELTY = [
  { upTo: 0.1, text: "Only songs you know well" },
  { upTo: 0.4, text: "Mostly familiar" },
  { upTo: 0.6, text: "Half familiar, half rare" },
  { upTo: 0.9, text: "Mostly rare" },
  { upTo: 1, text: "As unfamiliar as possible" },
];
const DAYS = [0, 1, 3, 7, 14, 30, 90, 180, 365];

const describeDays = (days: number) =>
  days === 0 ? "No limit" : `Last ${formatPlural(days, "day")}`;

function nameOf(seeds: Seed[]) {
  const names = seeds.slice(0, 2).map((seed) => seed.name);
  return `${names.join(" & ")} mix`.slice(0, 100);
}

/** Makes a mix from one to five songs or artists. */
export function MixBuilder() {
  const state = useLocation().state as { seeds?: Seed[] } | null;
  const [seeds, setSeeds] = useState<Seed[]>(state?.seeds ?? []);
  const [options, setOptions] = useState<Omit<MixDefinition, "seeds">>({
    length: 30,
    novelty: 0.3,
    avoidDays: 0,
    maxPerArtist: 2,
    variation: 0,
  });
  const [discover, setDiscover] = useState(false);
  const [excluded, setExcluded] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const playlist: SmartPlaylistInput | undefined =
    seeds.length > 0
      ? {
          kind: "mix",
          name: nameOf(seeds),
          definition: {
            ...options,
            seeds: seeds.map(({ type, id }) => ({ type, id })),
          },
        }
      : undefined;
  const { data, loading, error, refetch } = usePreview(playlist, {
    excluded,
    discover,
  });
  const set = (change: Partial<typeof options>) =>
    setOptions((previous) => ({ ...previous, ...change }));

  const songs = playlist && data ? data.songs : [];
  const duration = songs.reduce((sum, song) => sum + song.track.durationMs, 0);

  return (
    <Page
      title="New mix"
      description="Pick one or two songs that have the right feeling. The mix grows from there."
      artwork={seeds[0]?.image}
      actions={<LinkButton to="/playlists">Cancel</LinkButton>}>
      <div className={s.builder}>
        <div className={s.controls}>
          <SeedPicker seeds={seeds} onChange={setSeeds} />
          {playlist && (
            <div className={s.sliders}>
              <Range
                label="Familiar or new"
                value={options.novelty}
                min={0}
                max={1}
                step={0.05}
                display={
                  NOVELTY.find(({ upTo }) => options.novelty <= upTo)!.text
                }
                onChange={(novelty) => set({ novelty })}
              />
              <Range
                label="Length"
                value={options.length}
                min={10}
                max={100}
                step={5}
                display={`${options.length} songs`}
                onChange={(length) => set({ length })}
              />
              <Range
                label="Leave out what you just heard"
                value={DAYS.indexOf(options.avoidDays)}
                min={0}
                max={DAYS.length - 1}
                display={describeDays(options.avoidDays)}
                onChange={(index) => set({ avoidDays: DAYS[index]! })}
              />
              <Range
                label="Songs of one artist"
                value={options.maxPerArtist}
                min={1}
                max={10}
                display={`At most ${options.maxPerArtist}`}
                onChange={(maxPerArtist) => set({ maxPerArtist })}
              />
              <Switch
                checked={discover}
                onChange={setDiscover}
                label="Look for new artists"
                description="Adds songs that you have never played, by artists near your seeds. This takes some seconds."
              />
            </div>
          )}
        </div>
        <div className={s.preview} aria-busy={loading}>
          {!playlist ? (
            <EmptyState title="Your mix appears here">
              Start with a song that you cannot stop playing.
            </EmptyState>
          ) : error && !data ? (
            <ErrorState what="the mix" onRetry={refetch} />
          ) : !data ? (
            <SkeletonRows count={8} />
          ) : (
            <>
              <div className={s.previewheader}>
                <p>
                  <strong>{formatPlural(songs.length, "song")}</strong>,{" "}
                  {formatListening(duration)}
                  {loading && (
                    <span className={s.working}>
                      {discover ? "Looking for new artists…" : "Mixing…"}
                    </span>
                  )}
                </p>
                <div>
                  <Button
                    icon={<Casino />}
                    onClick={() => set({ variation: options.variation + 1 })}>
                    Mix again
                  </Button>
                  <Button
                    variant="primary"
                    icon={<SaveAlt />}
                    disabled={songs.length === 0 || loading}
                    onClick={() => setSaving(true)}>
                    Save
                  </Button>
                </div>
              </div>
              {songs.length === 0 ? (
                <EmptyState title="No song is left">
                  Allow more songs of one artist, or songs that you heard
                  lately.
                </EmptyState>
              ) : (
                <SongList
                  songs={songs}
                  onRemove={({ track }) =>
                    setExcluded((previous) => [...previous, track.id])
                  }
                />
              )}
            </>
          )}
        </div>
      </div>
      {playlist && (
        <SaveDialog
          // A new mix gets a new suggestion for its name.
          key={playlist.name}
          open={saving}
          onClose={() => setSaving(false)}
          playlist={playlist}
          songs={songs.length}
          excluded={excluded}
          discover={discover}
          autoUpdate={false}
          updateHint="Changes the songs when your listening changes. Songs that you add or remove in Spotify stay as you want them."
        />
      )}
    </Page>
  );
}
