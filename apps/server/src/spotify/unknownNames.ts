/**
 * Spotify has no names any more for some music that it removed: `name` is
 * null or empty, and the album or the artists can be missing. The catalogue
 * always stores a name, so that no page and no statistic has to expect such
 * an item. These are the names for what nobody knows:
 *
 * - A play is kept, with a provisional track that has the names below. Data
 *   that arrives later replaces them, as for an imported track.
 * - An item of the library is left out, unless the catalogue knows its name
 *   from an earlier time. There is nothing to show or to do with it.
 */
export const UNKNOWN_SONG = "Unknown song";
export const UNKNOWN_ALBUM = "Unknown album";
export const UNKNOWN_ARTIST = "Unknown artist";

const UNKNOWN_NAMES: (string | null)[] = [
  null,
  "",
  UNKNOWN_SONG,
  UNKNOWN_ALBUM,
  UNKNOWN_ARTIST,
];

/** Database filters for the name of items without and with a real one. */
export const UNKNOWN_NAME = { $in: UNKNOWN_NAMES };
export const HAS_NAME = { $nin: UNKNOWN_NAMES };

/**
 * Items without a real name have nothing in common, so never compare them by
 * name or look them up in other databases.
 */
export const isUnknownName = (name: string | null | undefined) =>
  UNKNOWN_NAMES.includes(name?.trim() ?? null);
