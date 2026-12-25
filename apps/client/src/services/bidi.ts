const RIGHT_TO_LEFT =
  /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}]/u;
const START = "\u2068";
const END = "\u2069";

export const hasRightToLeft = (text: string) => RIGHT_TO_LEFT.test(text);

/**
 * Puts invisible marks around a name in Arabic, Hebrew or another language
 * that is written from right to left. Without them, a number after the name
 * would jump to the other side of it.
 */
export const isolate = (text: string) =>
  hasRightToLeft(text) ? `${START}${text}${END}` : text;

/** The same for all texts in an answer of the server, except for its IDs. */
export function isolateAll<T>(value: T, key?: string): T {
  if (typeof value === "string") {
    return (key === "id" || key?.endsWith("Id") ? value : isolate(value)) as T;
  }
  if (Array.isArray(value)) {
    return value.map((entry) => isolateAll(entry)) as T;
  }
  return value !== null && typeof value === "object"
    ? (Object.fromEntries(
        Object.entries(value).map(([name, entry]) => [
          name,
          isolateAll(entry, name),
        ]),
      ) as T)
    : value;
}

/** The direction of a name that stands alone: its first letter decides. */
export const directionOf = (name: string) =>
  hasRightToLeft(/\p{L}/u.exec(name)?.[0] ?? "") ? "rtl" : undefined;

/**
 * The words of a text for an animation of each word. Every word becomes a box,
 * and boxes stand from left to right. So the words of a marked name stay
 * together, for an element with its own direction.
 */
export function splitWords(text: string) {
  let index = 0;
  return text
    .split(/(\u2068[^\u2069]*\u2069)/)
    .map((part) => ({
      isName: part.startsWith(START),
      words: part
        .split(/\s+/)
        .filter(Boolean)
        .map((word) => ({ word, index: index++ })),
    }))
    .filter(({ words }) => words.length > 0);
}

/** The first letter of a name, for a picture that is missing. */
export const initialOf = (name: string) =>
  [...name.replace(/[\u2066-\u2069]/g, "").trim()][0]?.toUpperCase() ?? "";
