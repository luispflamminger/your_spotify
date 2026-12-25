import { Close, Search } from "@mui/icons-material";
import { useState } from "react";

import { playlistsApi } from "../../../services/apis/playlists";
import { Chip, TextField, useQuery } from "../../../ui";

import s from "../Builder.module.css";

const MAX_FOUND = 12;

interface GenrePickerProps {
  genres: string[];
  onChange: (genres: string[]) => void;
}

/** Chooses genres, wide ones like "Rock" and narrow ones like "Shoegaze". */
export function GenrePicker({ genres, onChange }: GenrePickerProps) {
  const [query, setQuery] = useState("");
  const { data } = useQuery("playlists-genres", playlistsApi.genres);
  const all = data?.all ?? [];
  const wanted = query.trim().toLowerCase();
  // Without a search, the genres of the user's own music: the main one of each
  // group first.
  const groups = data?.suggestions.map(({ definition }) => definition.genres);
  const usual = [
    ...(groups?.flatMap((group) => group.slice(0, 1)) ?? []),
    ...(groups?.flatMap((group) => group.slice(1)) ?? []),
  ];
  const matching = wanted
    ? all
        .filter(
          ({ genre, label }) =>
            label.toLowerCase().includes(wanted) || genre.includes(wanted),
        )
        .sort(
          (a, b) =>
            Number(b.label.toLowerCase().startsWith(wanted)) -
            Number(a.label.toLowerCase().startsWith(wanted)),
        )
    : usual.flatMap(
        (genre) => all.find((option) => option.genre === genre) ?? [],
      );
  const found = matching
    .filter(({ genre }) => !genres.includes(genre))
    .slice(0, MAX_FOUND);

  return (
    <fieldset className={s.group}>
      <legend>Genres</legend>
      {genres.length > 0 && (
        <div className={s.chips}>
          {genres.map((genre) => (
            <Chip
              key={genre}
              selected
              icon={<Close />}
              onClick={() => onChange(genres.filter((own) => own !== genre))}>
              {all.find((option) => option.genre === genre)?.label ?? genre}
            </Chip>
          ))}
        </div>
      )}
      <TextField
        label="Search genres"
        hideLabel
        type="search"
        icon={<Search />}
        placeholder="Any genre. Search to choose"
        autoComplete="off"
        value={query}
        onChange={setQuery}
      />
      <div className={s.chips}>
        {found.map(({ genre, label }) => (
          <Chip
            key={genre}
            onClick={() => {
              onChange([...genres, genre]);
              setQuery("");
            }}>
            {label}
          </Chip>
        ))}
      </div>
    </fieldset>
  );
}
