import { removeDiacritics } from "../../tools/misc";

/** Makes different spellings of a name or title equal. */
function comparable(text: string) {
  const plain = removeDiacritics(text)
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^\p{L}\p{N}]/gu, "");
  // Some names have only symbols, for example "!!!".
  return plain || text.trim().toLowerCase();
}

/** Removes additions such as "(feat. X)", "[Remix]" or "- Remastered 2011". */
export function mainTitle(title: string) {
  return (
    title
      .replace(/\s*[([].*$/, "")
      .replace(/\s+-\s+.*$/, "")
      .replace(/\s+(feat|ft)\.?\s.*$/i, "")
      .trim() || title
  );
}

export function isSameName(a: string, b: string) {
  return comparable(a) === comparable(b);
}

export function isSameTitle(a: string, b: string) {
  return comparable(mainTitle(a)) === comparable(mainTitle(b));
}

// Common words of English titles that other languages rarely have.
const ENGLISH_WORDS = new Set(
  (
    "the you your my of and is are it i'm don't can't won't what when where " +
    "why how with for from this that these love heart night girl world " +
    "never always down out away back like feel know want need take make " +
    "gonna wanna without through about everything nothing something"
  ).split(" "),
);

const MIN_ENGLISH_TITLES = 3;
const MIN_ENGLISH_SHARE = 0.3;

/**
 * Whether an artist sings in English, from the titles. Many titles have only
 * one word, which often does not show the language, so a third of them is
 * already a lot. Too few titles say nothing.
 */
export function hasEnglishTitles(titles: string[]) {
  const english = titles.filter((title) =>
    mainTitle(title)
      .toLowerCase()
      .replace(/’/g, "'")
      .split(/[^\p{L}']+/u)
      .some((word) => ENGLISH_WORDS.has(word)),
  ).length;
  return (
    english >= MIN_ENGLISH_TITLES &&
    english / titles.length >= MIN_ENGLISH_SHARE
  );
}
