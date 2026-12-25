import { ExpandMore } from "@mui/icons-material";
import clsx from "clsx";
import { useState } from "react";

import {
  LearnedPlaylist,
  playlistsApi,
  PlaylistTrack,
  SortingMode,
  SortingSettings,
} from "../../../services/apis/playlists";
import {
  Artwork,
  Bars,
  Button,
  EntityList,
  EntityRow,
  ErrorState,
  formatPlural,
  formatShare,
  Meter,
  Segmented,
  SkeletonRows,
  useQuery,
} from "../../../ui";
import { artistNames } from "../../Library/links";

import s from "./Learning.module.css";

const MODES: { value: SortingMode; label: string }[] = [
  { value: "off", label: "Off" },
  { value: "suggest", label: "Suggest" },
  { value: "auto", label: "Automatic" },
];

/** The tests at the threshold that is nearest to a confidence. */
const testAt = ({ accuracy }: LearnedPlaylist, confidence: number) =>
  accuracy.reduce((best, entry) =>
    Math.abs(entry.threshold - confidence) <
    Math.abs(best.threshold - confidence)
      ? entry
      : best,
  );

/** The result of the tests in one sentence. */
function describeTests(playlist: LearnedPlaylist, confidence: number) {
  if (playlist.accuracy.length === 0) {
    return `Has ${formatPlural(playlist.songs, "song")}`;
  }
  const { suggested, right } = testAt(playlist, confidence);
  if (suggested === 0) {
    return "Never sure enough in the tests";
  }
  return suggested < 10
    ? `Right in ${right} of ${formatPlural(suggested, "test")}`
    : `Right in ${Math.round((right / suggested) * 10)} of 10 tests`;
}

interface PlaylistCardProps {
  playlist: LearnedPlaylist;
  settings: SortingSettings;
  onMode: (mode: SortingMode) => void;
}

export function PlaylistCard({
  playlist,
  settings,
  onMode,
}: PlaylistCardProps) {
  const [open, setOpen] = useState(false);
  const { mode, status } = playlist;
  const confidence = mode === "auto" ? settings.addFrom : settings.suggestFrom;
  return (
    <li className={s.playlist}>
      <div className={s.summary}>
        <Artwork images={playlist.image} name={playlist.name} size={56} />
        <div className={s.texts}>
          <strong>{playlist.name}</strong>
          <span>{describeTests(playlist, confidence)}</span>
        </div>
        {status !== "few-songs" && (
          <>
            <Segmented
              label={`Mode of ${playlist.name}`}
              size="sm"
              value={mode}
              // The server allows this only for playlists that it understands.
              options={MODES.filter(
                ({ value }) => value !== "auto" || status === "ready",
              )}
              onChange={onMode}
            />
            <Button
              variant="ghost"
              icon={<ExpandMore className={clsx({ [s.turned!]: open })} />}
              aria-label={`What the app learned about ${playlist.name}`}
              aria-expanded={open}
              onClick={() => setOpen(!open)}
            />
          </>
        )}
      </div>
      {open && <Details playlist={playlist} confidence={confidence} />}
    </li>
  );
}

function Details({
  playlist,
  confidence,
}: {
  playlist: LearnedPlaylist;
  confidence: number;
}) {
  const { genres, artists, years, nameGenres } = playlist;
  const { right, hidden } = testAt(playlist, confidence);
  const first = years[0]?.year ?? 0;
  const count = new Map(years.map(({ year, songs }) => [year, songs]));
  const length = years.length > 0 ? years.at(-1)!.year - first + 1 : 0;
  return (
    <div className={s.details}>
      <p>
        With {formatShare(confidence)} certainty, the app finds the place for{" "}
        {right} of {formatPlural(hidden, "hidden song")}. The others would wait
        without a suggestion.
        {nameGenres.length > 0 &&
          ` The name helps, too: it says ${nameGenres.join(" and ")}.`}
      </p>
      <div className={s.columns}>
        {genres.length > 0 && (
          <div>
            <h4>Genres</h4>
            <div className={s.meters}>
              {genres.slice(0, 6).map(({ genre, label, share }) => (
                <Meter key={genre} label={label} share={share} />
              ))}
            </div>
          </div>
        )}
        <div>
          <h4>Artists</h4>
          <p>
            {artists
              .slice(0, 8)
              .map(({ name, songs }) => `${name} (${songs})`)
              .join(", ")}
          </p>
        </div>
        {length > 1 && (
          <div>
            <h4>Years</h4>
            <Bars
              height={96}
              label={`Release years of ${playlist.name}`}
              data={Array.from({ length }, (_, index) => {
                const year = first + index;
                const songs = count.get(year) ?? 0;
                return {
                  key: String(year),
                  label:
                    index === 0 || index === length - 1
                      ? String(year)
                      : undefined,
                  value: songs,
                  title: `${year}: ${formatPlural(songs, "song")}`,
                };
              })}
            />
          </div>
        )}
      </div>
      <Examples id={playlist.id} />
    </div>
  );
}

function Examples({ id }: { id: string }) {
  const { data, error, refetch } = useQuery(`playlists-examples-${id}`, () =>
    playlistsApi.examples(id),
  );
  if (!data) {
    return error ? (
      <ErrorState what="the examples" onRetry={refetch} />
    ) : (
      <SkeletonRows count={3} />
    );
  }
  return (
    <div className={s.columns}>
      <Songs title="Typical songs" tracks={data.typical} />
      <Songs title="Songs that surprise the app" tracks={data.unusual} />
    </div>
  );
}

function Songs({ title, tracks }: { title: string; tracks: PlaylistTrack[] }) {
  return (
    tracks.length > 0 && (
      <div>
        <h4>{title}</h4>
        <EntityList>
          {tracks.map((track) => (
            <EntityRow
              key={track.id}
              name={track.name}
              images={track.album.image}
              detail={artistNames(track.artists)}
              to={`/song/${track.id}`}
              size={40}
            />
          ))}
        </EntityList>
      </div>
    )
  );
}
