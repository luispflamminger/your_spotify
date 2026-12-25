/** Small helpers for the English texts that the server writes. */

export const plural = (count: number, one: string, many = `${one}s`) =>
  `${count} ${count === 1 ? one : many}`;

const listFormat = new Intl.ListFormat("en-GB", { type: "conjunction" });

/** For example "A, B and 3 more". */
export function joinNames(names: string[], max: number) {
  const shown = names.slice(0, max);
  const others = names.length - shown.length;
  return others > 0
    ? `${shown.join(", ")} and ${others} more`
    : listFormat.format(shown);
}

const monthFormat = new Intl.DateTimeFormat("en", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

/** For example "March 2021". */
export const formatMonth = (date: Date) => monthFormat.format(date);
