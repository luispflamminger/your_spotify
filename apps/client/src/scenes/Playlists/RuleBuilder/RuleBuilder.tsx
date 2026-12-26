import { SaveAlt } from "@mui/icons-material";
import { useState } from "react";
import { useLocation } from "react-router-dom";

import {
  RuleSort,
  RulesDefinition,
  Season,
  SmartPlaylistInput,
} from "../../../services/apis/playlists";
import {
  Button,
  Chip,
  EmptyState,
  ErrorState,
  formatCount,
  formatListening,
  formatPlural,
  LinkButton,
  Page,
  Range,
  Segmented,
  Select,
  SkeletonRows,
  TextField,
} from "../../../ui";
import { SaveDialog } from "../SaveDialog";
import { SongList } from "../SongList";
import { usePreview } from "../usePreview";
import { GenrePicker } from "./GenrePicker";

import s from "../Builder.module.css";

const DECADES = [1960, 1970, 1980, 1990, 2000, 2010, 2020];
const SEASONS: Season[] = ["spring", "summer", "autumn", "winter"];
const TIMES = [
  { label: "Morning", from: 5, to: 11 },
  { label: "Afternoon", from: 11, to: 17 },
  { label: "Evening", from: 17, to: 22 },
  { label: "Night", from: 22, to: 5 },
];
const SORTS: Record<RuleSort, string> = {
  best: "Best match first",
  "most-played": "Most played first",
  "newest-likes": "Newest likes first",
  "longest-unheard": "Longest not heard first",
  shuffle: "Shuffled",
};
/** The two rules about the last play, as one choice. */
const LAST_PLAYED = [
  { value: "", label: "Any time", rules: {} },
  { value: "in-30", label: "In the last month", rules: { playedInDays: 30 } },
  { value: "in-365", label: "In the last year", rules: { playedInDays: 365 } },
  {
    value: "not-30",
    label: "Not in the last month",
    rules: { notPlayedForDays: 30 },
  },
  {
    value: "not-180",
    label: "Not in the last half year",
    rules: { notPlayedForDays: 180 },
  },
  {
    value: "not-365",
    label: "Not in the last year",
    rules: { notPlayedForDays: 365 },
  },
  {
    value: "not-1095",
    label: "Not in the last three years",
    rules: { notPlayedForDays: 1095 },
  },
];

const toNumber = (text: string) => (text ? Number(text) : undefined);

const toggle = <T,>(values: T[], value: T) =>
  values.includes(value)
    ? values.filter((other) => other !== value)
    : [...values, value];

/** Leaves out rules without a value, which the server does not expect. */
const clean = (rules: RulesDefinition) =>
  JSON.parse(JSON.stringify(rules)) as RulesDefinition;

const isOnlyGenres = ({
  source: _source,
  genres,
  sort: _sort,
  limit: _limit,
  maxPerArtist: _max,
  ...rules
}: RulesDefinition) => genres.length > 0 && Object.keys(rules).length === 0;

export interface RuleBuilderState {
  name: string;
  definition: RulesDefinition;
}

/** Makes a playlist from rules, with a live preview. */
export function RuleBuilder() {
  const state = useLocation().state as RuleBuilderState | null;
  const [rules, setRules] = useState<RulesDefinition>(
    state?.definition ?? {
      source: "liked",
      genres: [],
      sort: "best",
      limit: 100,
    },
  );
  const [excluded, setExcluded] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const definition = clean(rules);
  const playlist: SmartPlaylistInput = {
    kind: isOnlyGenres(definition) ? "genre" : "rules",
    name: state?.name ?? "My playlist",
    definition,
  };
  const { data, loading, error, refetch } = usePreview(playlist, {
    excluded,
    discover: false,
  });

  const set = (change: Partial<RulesDefinition>) =>
    setRules((previous) => ({ ...previous, ...change }));
  const { listened = {} } = rules;
  function setListened(change: RulesDefinition["listened"]) {
    const { seasons, ...next } = { ...listened, ...change };
    const all = { ...next, ...(seasons?.length ? { seasons } : {}) };
    set({
      listened: Object.values(all).some((value) => value !== undefined)
        ? all
        : undefined,
    });
  }
  const lastPlayed = LAST_PLAYED.find(
    ({
      rules: { notPlayedForDays, playedInDays },
    }: {
      rules: { notPlayedForDays?: number; playedInDays?: number };
    }) =>
      notPlayedForDays === rules.notPlayedForDays &&
      playedInDays === rules.playedInDays,
  );
  const songs = data?.songs ?? [];
  const duration = songs.reduce((sum, song) => sum + song.track.durationMs, 0);

  return (
    <Page
      title={state?.name ?? "New playlist from rules"}
      description="Songs join and leave the playlist by themselves when they match or stop to match."
      actions={<LinkButton to="/playlists">Cancel</LinkButton>}>
      <div className={s.builder}>
        <div className={s.controls}>
          <Segmented
            label="Songs to choose from"
            value={rules.source}
            options={[
              { value: "liked", label: "Liked songs" },
              { value: "all", label: "Everything you played" },
            ]}
            onChange={(source) => set({ source })}
          />
          <GenrePicker
            genres={rules.genres}
            onChange={(genres) => set({ genres })}
          />
          <fieldset className={s.group}>
            <legend>Released</legend>
            <div className={s.fields}>
              <Select
                label="Released from"
                value={rules.releasedFrom ?? ""}
                onChange={(event) =>
                  set({ releasedFrom: toNumber(event.target.value) })
                }>
                <option value="">Any year</option>
                {DECADES.map((year) => (
                  <option key={year} value={year}>
                    From {year}
                  </option>
                ))}
              </Select>
              <Select
                label="Released until"
                value={rules.releasedTo ?? ""}
                onChange={(event) =>
                  set({ releasedTo: toNumber(event.target.value) })
                }>
                <option value="">Until now</option>
                {DECADES.map((year) => (
                  <option key={year} value={year + 9}>
                    Until {year + 9}
                  </option>
                ))}
              </Select>
            </div>
          </fieldset>
          <fieldset className={s.group}>
            <legend>Your plays</legend>
            <div className={s.fields}>
              <TextField
                label="At least"
                type="number"
                min={1}
                placeholder="Any number"
                value={rules.minPlays ?? ""}
                onChange={(value) =>
                  set({ minPlays: toNumber(value) || undefined })
                }
              />
              <TextField
                label="At most"
                type="number"
                min={0}
                placeholder="Any number"
                value={rules.maxPlays ?? ""}
                onChange={(value) => set({ maxPlays: toNumber(value) })}
              />
            </div>
            <Select
              label="Last played"
              value={lastPlayed?.value ?? ""}
              onChange={(event) =>
                set({
                  notPlayedForDays: undefined,
                  playedInDays: undefined,
                  ...LAST_PLAYED.find(
                    ({ value }) => value === event.target.value,
                  )!.rules,
                })
              }>
              {LAST_PLAYED.map(({ value, label }) => (
                <option key={value} value={value}>
                  Last played: {label.toLowerCase()}
                </option>
              ))}
            </Select>
          </fieldset>
          <fieldset className={s.group}>
            <legend>You listened to it in</legend>
            <div className={s.chips}>
              {SEASONS.map((season) => (
                <Chip
                  key={season}
                  selected={listened.seasons?.includes(season) ?? false}
                  onClick={() =>
                    setListened({
                      seasons: toggle(listened.seasons ?? [], season),
                    })
                  }>
                  {season[0]!.toUpperCase() + season.slice(1)}
                </Chip>
              ))}
            </div>
            <div className={s.chips}>
              {TIMES.map(({ label, from, to }) => {
                const selected = listened.hours?.from === from;
                return (
                  <Chip
                    key={label}
                    selected={selected}
                    onClick={() =>
                      setListened({
                        hours: selected ? undefined : { from, to },
                      })
                    }>
                    {label}
                  </Chip>
                );
              })}
              <Chip
                selected={listened.weekdays === "weekend"}
                onClick={() =>
                  setListened({
                    weekdays: listened.weekdays ? undefined : "weekend",
                  })
                }>
                Weekend
              </Chip>
            </div>
          </fieldset>
          <fieldset className={s.group}>
            <legend>Liked</legend>
            <div className={s.fields}>
              <TextField
                label="From"
                type="date"
                value={rules.likedFrom ?? ""}
                onChange={(value) => set({ likedFrom: value || undefined })}
              />
              <TextField
                label="Until"
                type="date"
                value={rules.likedTo ?? ""}
                onChange={(value) => set({ likedTo: value || undefined })}
              />
            </div>
          </fieldset>
          <fieldset className={s.group}>
            <legend>Playlist</legend>
            <Select
              label="Order"
              value={rules.sort}
              onChange={(event) =>
                set({ sort: event.target.value as RuleSort })
              }>
              {Object.entries(SORTS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
            <Range
              label="Length"
              value={rules.limit}
              min={10}
              max={500}
              step={10}
              display={`Up to ${rules.limit} songs`}
              onChange={(limit) => set({ limit })}
            />
          </fieldset>
        </div>
        <div className={s.preview} aria-busy={loading}>
          {!data ? (
            error ? (
              <ErrorState what="the songs" onRetry={refetch} />
            ) : (
              <SkeletonRows count={8} />
            )
          ) : (
            <>
              <div className={s.previewheader}>
                <p aria-live="polite">
                  <strong>
                    {data.total === 1
                      ? "1 song matches"
                      : `${formatCount(data.total)} songs match`}
                  </strong>
                  {songs.length < data.total
                    ? `, the first ${formatCount(songs.length)} are in the playlist`
                    : songs.length > 0 && `, ${formatListening(duration)}`}
                </p>
                <div>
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
                <EmptyState title="No song matches all rules">
                  Take one of the rules away
                  {rules.source === "liked" &&
                    ", or choose from everything you played"}
                  .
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
      <SaveDialog
        open={saving}
        onClose={() => setSaving(false)}
        playlist={playlist}
        songs={songs.length}
        excluded={excluded}
        discover={false}
        autoUpdate
        updateHint={`Adds songs that match (${formatPlural(rules.limit, "song")} at most) and removes those that do not match any more. Songs that you add or remove in Spotify stay as you want them.`}
      />
    </Page>
  );
}
