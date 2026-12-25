import { AlbumInfo } from "./queries";
import { simplify } from "./recordings";
import { createLikedMatcher, getSongs, Song } from "./songs";
import { LibraryView } from "./view";

export interface AlbumCoverage {
  /** Different songs of the album that the user likes. */
  liked: number;
  /** Different songs of the album that the user has played. */
  heard: number;
  /** Plays of the songs of the album, also of other releases of them. */
  plays: number;
  lastPlayedAt?: Date;
}

/**
 * How much of each album the user likes and has heard. The catalogue has only
 * the songs that were played or are in a library, so compare the numbers with
 * the total of the album to know what is left.
 */
export async function getAlbumCoverage(view: LibraryView, albumIds: string[]) {
  const [tracks, liked, playedSongs] = await Promise.all([
    getSongs({ album: { $in: albumIds } }),
    view.liked(),
    view.playedSongs(),
  ]);
  const isLiked = createLikedMatcher(liked);
  const songsByAlbum = new Map<string, Map<string, Song[]>>();
  for (const track of tracks) {
    const songs = songsByAlbum.get(track.album) ?? new Map();
    songs.set(track.song, [...(songs.get(track.song) ?? []), track]);
    songsByAlbum.set(track.album, songs);
  }
  const coverage = new Map<string, AlbumCoverage>();
  for (const [albumId, songs] of songsByAlbum) {
    const entry: AlbumCoverage = { liked: 0, heard: 0, plays: 0 };
    for (const [song, releases] of songs) {
      entry.liked += releases.some(isLiked) ? 1 : 0;
      const played = playedSongs.get(song);
      if (played) {
        entry.heard += 1;
        entry.plays += played.plays;
        if (!entry.lastPlayedAt || played.lastPlayedAt > entry.lastPlayedAt) {
          entry.lastPlayedAt = played.lastPlayedAt;
        }
      }
    }
    coverage.set(albumId, entry);
  }
  return coverage;
}

const EDITION =
  /\b(?:deluxe|expanded|extended|special|anniversary|remaster(?:ed)?|edition|version|bonus|explicit|clean|complete|super|\d+(?:th|st|nd|rd)|years?)\b/;

/** Equal for the standard, the deluxe and the remastered edition. */
export function albumKey(album: Pick<AlbumInfo, "name" | "artists">) {
  const title = normaliseAlbumTitle(album.name);
  return `${simplify(album.artists[0]?.name ?? "")}|${title}`;
}

function normaliseAlbumTitle(name: string) {
  const withoutNotes = name
    .replace(/[([][^)\]]*[)\]]/g, (note) => (isEdition(note) ? " " : note))
    .split(/\s[-–—]\s/)
    .filter((part, i) => i === 0 || !isEdition(part))
    .join(" ");
  return simplify(withoutNotes) || simplify(name) || name;
}

const isEdition = (note: string) => EDITION.test(note.toLowerCase());
