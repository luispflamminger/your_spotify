const names = new Intl.DisplayNames("en", { type: "region" });

/** English says "in the Netherlands", but "in Germany". */
const WITH_ARTICLE = new Set([
  ...["AE", "BS", "CD", "CF", "CG", "DO", "FK", "GB", "GM", "KM", "KY", "MH"],
  ...["MV", "NL", "PH", "SB", "SC", "TC", "US", "VG", "VI"],
]);

/** "Netherlands" */
export function countryName(code: string) {
  try {
    return names.of(code) ?? code;
  } catch {
    return code;
  }
}

/** "the Netherlands", for the middle of a sentence. */
export const countryInText = (code: string) =>
  WITH_ARTICLE.has(code) ? `the ${countryName(code)}` : countryName(code);
