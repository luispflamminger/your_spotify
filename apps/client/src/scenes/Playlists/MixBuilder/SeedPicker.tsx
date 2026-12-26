import { Close, Search } from "@mui/icons-material";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useDeferredValue, useState } from "react";

import { playlistsApi } from "../../../services/apis/playlists";
import { Artwork, Button, TextField, useQuery } from "../../../ui";
import { artistNames } from "../../Library/links";

import s from "./SeedPicker.module.css";

export interface Seed {
  type: "track" | "artist";
  id: string;
  name: string;
  detail: string;
  image?: string;
}

const MAX_SEEDS = 5;

interface SeedPickerProps {
  seeds: Seed[];
  onChange: (seeds: Seed[]) => void;
}

/** Finds songs and artists in the user's music. */
export function SeedPicker({ seeds, onChange }: SeedPickerProps) {
  const reduced = useReducedMotion();
  const [query, setQuery] = useState("");
  const deferred = useDeferredValue(query.trim());
  const { data } = useQuery(`playlists-seeds-${deferred}`, () =>
    playlistsApi.seeds(deferred),
  );
  const chosen = new Set(seeds.map((seed) => seed.id));
  const found: Seed[] = data
    ? [
        ...data.artists.map((artist) => ({
          type: "artist" as const,
          id: artist.id,
          name: artist.name,
          detail: "Artist",
          image: artist.image,
        })),
        ...data.songs.map((song) => ({
          type: "track" as const,
          id: song.id,
          name: song.name,
          detail: artistNames(song.artists),
          image: song.album.image,
        })),
      ].filter((seed) => !chosen.has(seed.id))
    : [];

  return (
    <div className={s.root}>
      <ul className={s.seeds} aria-label="Seeds of the mix">
        <AnimatePresence initial={false} mode="popLayout">
          {seeds.map((seed) => (
            <motion.li
              key={seed.id}
              layout={!reduced}
              initial={{ opacity: 0, scale: reduced ? 1 : 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: reduced ? 1 : 0.8 }}
              transition={{ duration: 0.25, ease: [0.2, 0.8, 0.2, 1] }}>
              <Artwork
                images={seed.image}
                name={seed.name}
                size={72}
                round={seed.type === "artist"}
              />
              <div>
                <strong>{seed.name}</strong>
                <span>{seed.detail}</span>
              </div>
              <Button
                size="sm"
                variant="ghost"
                icon={<Close />}
                aria-label={`Remove ${seed.name}`}
                onClick={() =>
                  onChange(seeds.filter((other) => other.id !== seed.id))
                }
              />
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
      {seeds.length < MAX_SEEDS && (
        <>
          <TextField
            label={seeds.length === 0 ? "Start with" : "Add another one"}
            icon={<Search />}
            type="search"
            placeholder="A song or an artist"
            autoComplete="off"
            value={query}
            onChange={setQuery}
          />
          {!query && seeds.length === 0 && found.length > 0 && (
            <p className={s.hint}>You played these a lot lately</p>
          )}
          {(query || seeds.length === 0) && (
            <ul className={s.results} aria-label="Songs and artists">
              {found.map((seed) => (
                <li key={seed.id}>
                  <button
                    type="button"
                    onClick={() => {
                      onChange([...seeds, seed]);
                      setQuery("");
                    }}>
                    <Artwork
                      images={seed.image}
                      name={seed.name}
                      size={40}
                      round={seed.type === "artist"}
                    />
                    <span>
                      <strong>{seed.name}</strong>
                      <span>{seed.detail}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {data && query && found.length === 0 && (
            <p className={s.hint}>
              Nothing in your music has this name. Seeds are songs that you have
              played or liked.
            </p>
          )}
        </>
      )}
    </div>
  );
}
