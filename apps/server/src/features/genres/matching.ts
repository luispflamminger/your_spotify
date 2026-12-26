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
function mainTitle(title: string) {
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

// Words that German song titles often have and English ones do not.
const GERMAN_WORDS = new Set(
  (
    "ich du er wir ihr nicht nichts und oder der das den dem des ein eine " +
    "einen einer ist bin bist sind mein meine meinen dein deine deinen kein " +
    "keine auf für fur mit ohne zu zum zur im vom von aus bei nach wie wenn " +
    "wer wo nur noch immer nie alles mehr schon jetzt heute morgen nacht " +
    "liebe leben welt zeit geld herz mir mich dir dich uns es auch weil " +
    "bis hab habe hast hat kann kannst will willst geht komm mann frau " +
    "junge jungs mädchen straße strasse sterne himmel wieder bleib gut"
  ).split(" "),
);

function isGermanTitle(title: string) {
  const text = title.toLowerCase();
  return (
    /[äöüß]/.test(text) ||
    text.split(/[^\p{L}]+/u).some((word) => GERMAN_WORDS.has(word))
  );
}

/**
 * The share of titles that are clearly German. One-word titles often do not
 * show their language, so 0.25 is already a lot.
 */
export function germanTitleShare(titles: string[]) {
  return titles.length === 0
    ? 0
    : titles.filter(isGermanTitle).length / titles.length;
}
