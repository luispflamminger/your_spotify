/** Who spends less than this part of the time in each country has no home. */
const MIN_SHARE = 0.25;

/**
 * The country with the most plays. Only there the time zone of the settings
 * gives the hour that the user saw on the clock. Undefined if no play has a
 * country, and for people who always travel.
 */
export function findHomeCountry(plays: { country?: string }[]) {
  const counts = new Map<string, number>();
  let located = 0;
  for (const { country } of plays) {
    if (country !== undefined) {
      located += 1;
      counts.set(country, (counts.get(country) ?? 0) + 1);
    }
  }
  const [best] = [...counts].sort((a, b) => b[1] - a[1]);
  return best && best[1] >= located * MIN_SHARE ? best[0] : undefined;
}
