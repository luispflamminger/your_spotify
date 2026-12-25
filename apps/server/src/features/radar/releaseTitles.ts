import { removeDiacritics } from "../../tools/misc";

const GUESTS =
  /\s*[([](?:feat|ft|featuring|with)\b[^)\]]*[)\]]|\s(?:feat|ft)\.\s.*$/gi;
// What makes another version of the same music. "Live" and "Remix" do not.
const VERSION =
  /\b(?:deluxe|expanded|extended|bonus|anniversary|special|limited|complete|clean|explicit|edited|remaster(?:ed)?|sped[ -]?up|slowed|reverb|nightcore|instrumentals?|a ?cappella|version|edition|edit|single|ep)\b/i;

const plain = (text: string) =>
  removeDiacritics(text)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/** Equal for all versions of a release, for example "X" and "X (Deluxe)". */
export function releaseKey(title: string) {
  const main = title
    .replace(GUESTS, " ")
    .replace(/\s*[([]([^)\]]*)[)\]]/g, (whole, note: string) =>
      VERSION.test(note) ? " " : whole,
    )
    .split(/\s[-–—]\s/)
    .filter((part, i) => i === 0 || !VERSION.test(part))
    .join(" ")
    .replace(/\s+ep$/i, "");
  return plain(main) || title.trim().toLowerCase();
}

const NEW_EDITION =
  /\b(?:deluxe|expanded|anniversary|remaster(?:ed)?|complete|(?:special|limited|bonus) edition)\b/i;

/** An old release that comes out again with more songs or a better sound. */
export const isNewEdition = (title: string) => NEW_EDITION.test(title);
