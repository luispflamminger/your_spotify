import { isUnknownName } from "../../spotify/unknownNames";
import { removeDiacritics } from "../../tools/misc";
import { ArtistName, TrackInfo } from "./queries";

/**
 * The same recording has several track IDs at Spotify: on the single, on the
 * album, on the deluxe edition and on compilations.
 */

type NamedTrack = Pick<TrackInfo, "id" | "name" | "artists">;
type Recording = NamedTrack & Pick<TrackInfo, "durationMs" | "isrc">;

/** Longest difference between two masters of one recording. */
const MAX_DURATION_DIFFERENCE_MS = 3000;

const FEATURED_ARTISTS =
  /[([]\s*(?:feat|ft|featuring|with)\b[^)\]]*[)\]]|\s(?:feat|ft)\.\s.*$/gi;
// Words that say where a recording was released, not that it is another one.
// "Live", "Acoustic" or "Remix" must stay.
const RELEASE_NOTE =
  /^(?:(?:\d{4}|digital|digitally|new|original|remaster(?:ed|izado)?|single|album|lp|deluxe|bonus|track|version|edition|explicit|clean|mono|stereo|mix|master)\s*)+$/i;
// A mix alone can be another recording, but not the "original mix".
const OTHER_MIX = /\bmix\b/i;
const ORIGINAL_MIX = /\b(?:original|stereo|mono) mix\b/i;

const isReleaseNote = (text: string) => {
  const words = text.replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  return (
    RELEASE_NOTE.test(words) &&
    (!OTHER_MIX.test(words) || ORIGINAL_MIX.test(words))
  );
};

const HAS_NOTES = /[([]|\s[-–—]\s|\s(?:feat|ft)\./i;

/** Makes titles of the same song on different releases equal. */
export function normaliseTitle(title: string) {
  // Most titles have no notes, and this runs for all played songs.
  const plain = !HAS_NOTES.test(title)
    ? title
    : title
        .replace(FEATURED_ARTISTS, " ")
        .replace(/[([]([^)\]]*)[)\]]/g, (whole, note: string) =>
          isReleaseNote(note) ? " " : whole,
        )
        .split(/\s[-–—]\s/)
        .filter((part, i) => i === 0 || !isReleaseNote(part))
        .join(" ");
  const words = simplify(plain);
  // A title without letters, for example "?", must not match all others.
  return words || title.trim().toLowerCase();
}

/** Lower case without accents and punctuation. */
export const simplify = (text: string) =>
  // Plain text needs no slow replacements.
  (/^[a-z0-9 ]*$/i.test(text) ? text : removeDiacritics(text))
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/** An artist without a name is only equal to itself. */
export const artistKey = ({ id, name }: ArtistName) =>
  isUnknownName(name) ? id : simplify(name);

/**
 * Equal for all releases of a song by the same main artist. Songs without a
 * name are only equal to themselves.
 */
export const songKey = ({ id, name, artists: [artist] }: NamedTrack) =>
  isUnknownName(name)
    ? id
    : `${artist ? artistKey(artist) : ""}|${normaliseTitle(name)}`;

/** A version with a guest is another recording than the one without. */
const artistsKey = ({ artists }: Recording) =>
  artists.map(artistKey).sort().join("|");

/** Finds the tracks that are the same recording. Groups have two or more. */
export function groupSameRecordings<T extends Recording>(tracks: T[]) {
  // Each track points to another one of its group, the first to itself.
  const parents = tracks.map((_, i) => i);
  const rootOf = (i: number): number =>
    parents[i] === i ? i : (parents[i] = rootOf(parents[i]!));
  const join = (a: number, b: number) => {
    parents[rootOf(b)] = rootOf(a);
  };

  const byIsrc = new Map<string, number>();
  const bySong = new Map<string, number[]>();
  tracks.forEach((track, i) => {
    if (track.isrc) {
      const first = byIsrc.get(track.isrc);
      if (first === undefined) {
        byIsrc.set(track.isrc, i);
      } else {
        join(first, i);
      }
    }
    const key = `${songKey(track)}|${artistsKey(track)}`;
    const sameSong = bySong.get(key) ?? [];
    for (const other of sameSong) {
      const difference = Math.abs(tracks[other]!.durationMs - track.durationMs);
      if (difference <= MAX_DURATION_DIFFERENCE_MS) {
        join(other, i);
      }
    }
    bySong.set(key, [...sameSong, i]);
  });

  const groups = new Map<number, T[]>();
  tracks.forEach((track, i) => {
    const root = rootOf(i);
    groups.set(root, [...(groups.get(root) ?? []), track]);
  });
  return [...groups.values()].filter((group) => group.length > 1);
}
