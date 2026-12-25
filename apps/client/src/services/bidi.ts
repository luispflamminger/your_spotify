const RIGHT_TO_LEFT =
  /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}]/u;
const START = "\u2068";
const END = "\u2069";

/**
 * Puts invisible marks around a name in Arabic, Hebrew or another language
 * that is written from right to left. Without them, a number after the name
 * would jump to the other side of it.
 */
export const isolate = (text: string) =>
  RIGHT_TO_LEFT.test(text) ? `${START}${text}${END}` : text;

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

/** The first letter of a name, for a picture that is missing. */
export const initialOf = (name: string) =>
  [...name.replace(/[\u2066-\u2069]/g, "").trim()][0]?.toUpperCase() ?? "";
