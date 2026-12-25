import { AlbumModel } from "../../database/Models";
import { isUnknownName } from "../../spotify/unknownNames";
import { AlbumInfo, getArtistNames } from "./queries";
import { artistKey, simplify } from "./recordings";
import { createLikedMatcher, getSongs, Song } from "./songs";
import { LibraryView } from "./view";

export interface AlbumCoverage {
  /** Different songs of the album that the user likes. */
  liked: number;
  /** Different songs of the album that the user has played or likes. */
  heard: number;
  /** Plays of the songs of the album, also of other releases of them. */
  plays: number;
  lastPlayedAt?: Date;
}

/** Finds all stored editions of the albums, by `albumKey`. */
async function findEditions(albums: AlbumInfo[]) {
  const wanted = new Set(albums.map(albumKey));
  const stored = await AlbumModel.find(
    { artists: { $in: albums.flatMap(({ artists }) => artists[0]?.id ?? []) } },
    { _id: 0, id: 1, name: 1, artists: { $slice: 1 } },
  ).lean();
  const names = await getArtistNames(stored.flatMap((album) => album.artists));
  const keyByAlbumId = new Map(
    albums.map((album) => [album.id, albumKey(album)]),
  );
  for (const { id, name, artists } of stored) {
    const artist = names.get(artists[0]!);
    const key = albumKey({ id, name, artists: artist ? [artist] : [] });
    if (wanted.has(key)) {
      keyByAlbumId.set(id, key);
    }
  }
  return keyByAlbumId;
}

/**
 * How much of each album the user likes and has heard, by `albumKey`. A song
 * counts on any release, and all editions of an album are one album here.
 *
 * The catalogue has only the songs that were played or are in a library, so
 * compare the numbers with the total of the album to know what is left.
 */
export async function getAlbumCoverage(view: LibraryView, albums: AlbumInfo[]) {
  const [keyByAlbumId, liked, playedSongs] = await Promise.all([
    findEditions(albums),
    view.liked(),
    view.playedSongs(),
  ]);
  const tracks = await getSongs({ album: { $in: [...keyByAlbumId.keys()] } });
  const isLiked = createLikedMatcher(liked);
  const songsByAlbum = new Map<string, Map<string, Song[]>>();
  for (const track of tracks) {
    const key = keyByAlbumId.get(track.album)!;
    const songs = songsByAlbum.get(key) ?? new Map<string, Song[]>();
    songs.set(track.song, [...(songs.get(track.song) ?? []), track]);
    songsByAlbum.set(key, songs);
  }
  const coverage = new Map<string, AlbumCoverage>();
  for (const [key, songs] of songsByAlbum) {
    const entry: AlbumCoverage = { liked: 0, heard: 0, plays: 0 };
    for (const [song, releases] of songs) {
      const likesSong = releases.some(isLiked);
      const played = playedSongs.get(song);
      entry.liked += likesSong ? 1 : 0;
      entry.heard += likesSong || played ? 1 : 0;
      if (played) {
        entry.plays += played.plays;
        if (!entry.lastPlayedAt || played.lastPlayedAt > entry.lastPlayedAt) {
          entry.lastPlayedAt = played.lastPlayedAt;
        }
      }
    }
    coverage.set(key, entry);
  }
  return coverage;
}

const EDITION =
  /\b(?:deluxe|expanded|extended|special|anniversary|remaster(?:ed)?|edition|version|bonus|explicit|clean|complete|super|\d+(?:th|st|nd|rd)|years?)\b/;

/** Equal for the standard, the deluxe and the remastered edition. */
export function albumKey(album: Pick<AlbumInfo, "id" | "name" | "artists">) {
  if (isUnknownName(album.name)) {
    return album.id;
  }
  const [artist] = album.artists;
  const title = normaliseAlbumTitle(album.name);
  return `${artist ? artistKey(artist) : ""}|${title}`;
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
