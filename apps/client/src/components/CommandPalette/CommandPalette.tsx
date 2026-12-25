import { Search } from "@mui/icons-material";
import clsx from "clsx";
import { KeyboardEvent, ReactNode, useEffect, useRef, useState } from "react";

import { api } from "../../services/apis/api";
import { useNavigate } from "../../services/hooks/useNavigate";
import { Artwork } from "../../ui";
import { useNavigation } from "../Layout/useNavigation";

import s from "./CommandPalette.module.css";

interface Entry {
  key: string;
  to: string;
  name: string;
  detail: string;
  icon: ReactNode;
}

const MIN_LENGTH = 2;
const DELAY_MS = 180;

const names = (artists: { name: string }[]) =>
  artists.map((artist) => artist.name).join(", ");

async function searchMusic(text: string): Promise<Entry[]> {
  const { data } = await api.search(encodeURIComponent(text));
  return [
    ...data.artists
      .slice(0, 4)
      .map((artist) => ({
        key: `artist-${artist.id}`,
        to: `/artist/${artist.id}`,
        name: artist.name,
        detail: "Artist",
        icon: (
          <Artwork images={artist.images} name={artist.name} size={36} round />
        ),
      })),
    ...data.tracks
      .slice(0, 6)
      .map((track) => ({
        key: `song-${track.id}`,
        to: `/song/${track.id}`,
        name: track.name,
        detail: `Song by ${names(track.full_artists)}`,
        icon: (
          <Artwork
            images={track.full_album?.images}
            name={track.name}
            size={36}
          />
        ),
      })),
    ...data.albums
      .slice(0, 4)
      .map((album) => ({
        key: `album-${album.id}`,
        to: `/album/${album.id}`,
        name: album.name,
        detail: `Album by ${names(album.full_artists)}`,
        icon: <Artwork images={album.images} name={album.name} size={36} />,
      })),
  ];
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
}

/** Finds pages of the app, and artists, songs and albums (Ctrl K). */
export function CommandPalette({ open, onClose }: CommandPaletteProps) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (open) {
      ref.current?.showModal();
    } else {
      ref.current?.close();
    }
  }, [open]);

  return (
    <dialog
      ref={ref}
      className={s.root}
      aria-label="Search"
      onClose={onClose}
      onClick={(event) => event.target === ref.current && onClose()}>
      {open && <PaletteContent onClose={onClose} />}
    </dialog>
  );
}

function PaletteContent({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const [text, setText] = useState("");
  const [music, setMusic] = useState<Entry[]>([]);
  const [selected, setSelected] = useState(0);
  const [loading, setLoading] = useState(false);
  const listRef = useRef<HTMLUListElement>(null);
  const query = text.trim();

  const pages = useNavigation()
    .flatMap((group) => group.links)
    .filter((link) => link.label.toLowerCase().includes(query.toLowerCase()))
    .map(
      (link): Entry => ({
        key: link.to,
        to: link.to,
        name: link.label,
        detail: "Page",
        icon: <span className={s.pageicon}>{link.icon}</span>,
      }),
    );
  const entries = query.length >= MIN_LENGTH ? [...pages, ...music] : pages;

  useEffect(() => {
    setSelected(0);
    if (query.length < MIN_LENGTH) {
      setMusic([]);
      setLoading(false);
      return undefined;
    }
    let active = true;
    setLoading(true);
    const timer = setTimeout(async () => {
      const result = await searchMusic(query).catch(() => []);
      if (active) {
        setMusic(result);
        setLoading(false);
      }
    }, DELAY_MS);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query]);

  useEffect(() => {
    listRef.current
      ?.querySelector("[aria-selected=true]")
      ?.scrollIntoView({ block: "nearest" });
  }, [selected]);

  function go(entry: Entry | undefined) {
    if (entry) {
      navigate(entry.to);
      onClose();
    }
  }

  function onKeyDown(event: KeyboardEvent) {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (step && entries.length > 0) {
      event.preventDefault();
      setSelected((selected + step + entries.length) % entries.length);
    } else if (event.key === "Enter") {
      go(entries[selected]);
    }
  }

  return (
    <>
      <div className={s.input}>
        <Search />
        <input
          autoFocus
          type="search"
          role="combobox"
          aria-expanded
          aria-controls="palette-results"
          aria-activedescendant={entries[selected]?.key}
          placeholder="Search artists, songs, albums and pages"
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={onKeyDown}
        />
      </div>
      <ul
        ref={listRef}
        id="palette-results"
        className={s.results}
        role="listbox"
        aria-busy={loading}>
        {entries.map((entry, index) => (
          <li
            key={entry.key}
            id={entry.key}
            role="option"
            aria-selected={index === selected}
            className={clsx({ [s.selected!]: index === selected })}
            onPointerMove={() => setSelected(index)}
            onClick={() => go(entry)}>
            {entry.icon}
            <span className={s.name}>{entry.name}</span>
            <span className={s.detail}>{entry.detail}</span>
          </li>
        ))}
        {entries.length === 0 && (
          <li className={s.none}>
            {loading
              ? "Searching…"
              : `Nothing in your history matches “${query}”`}
          </li>
        )}
      </ul>
    </>
  );
}
