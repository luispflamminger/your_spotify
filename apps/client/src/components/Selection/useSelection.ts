import { useRef, useState } from "react";

export interface SelectableRow {
  key: string;
  songId: string;
}

/**
 * Several songs of a list, for "Add to a playlist". Rows have their own keys,
 * because the history contains the same song many times.
 */
export function useSelection(rows: SelectableRow[]) {
  const [selected, setSelected] = useState<ReadonlySet<string>>();
  const anchor = useRef<string>(undefined);

  function toggle(key: string, range: boolean) {
    const next = new Set(selected);
    const from = rows.findIndex((row) => row.key === anchor.current);
    const to = rows.findIndex((row) => row.key === key);
    if (range && from >= 0) {
      rows
        .slice(Math.min(from, to), Math.max(from, to) + 1)
        .forEach((row) => next.add(row.key));
    } else if (!next.delete(key)) {
      next.add(key);
    }
    anchor.current = key;
    setSelected(next);
  }

  function stop() {
    anchor.current = undefined;
    setSelected(undefined);
  }

  return {
    active: selected !== undefined,
    songIds: [
      ...new Set(
        rows.filter((row) => selected?.has(row.key)).map((row) => row.songId),
      ),
    ],
    start: () => setSelected(new Set()),
    stop,
    /** For the `selection` property of a row. */
    of: (key: string) =>
      selected && {
        selected: selected.has(key),
        onToggle: (range: boolean) => toggle(key, range),
      },
  };
}
