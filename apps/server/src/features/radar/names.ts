import { removeDiacritics } from "../../tools/misc";

/**
 * Makes spellings of one name equal: "OG KEEMO" and "OG Keemo", "Mr. Hurley
 * und die Pulveraffen" and "Mr. Hurley & Die Pulveraffen". Only complete
 * names are compared, because short names are part of many others.
 */
export function nameKey(name: string) {
  const plain = removeDiacritics(name.normalize("NFKC"))
    .toLowerCase()
    .replace(/\$/g, "s")
    .replace(/€/g, "e")
    .replace(/\s(?:&|\+|und|and)\s/g, " and ")
    .replace(/&/g, "and")
    .replace(/[^\p{L}\p{N}]/gu, "");
  // Some names have only symbols, for example "!!!".
  return plain || name.trim().toLowerCase();
}
