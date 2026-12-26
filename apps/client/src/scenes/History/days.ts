import { History, PlaySums } from "../../services/apis/api";

type Play = History["plays"][number];

export interface HistoryDay {
  /** Like "2026-12-24". */
  id: string;
  /** Of the whole day, also of plays that are not loaded yet. */
  total: PlaySums | undefined;
  plays: Play[];
}

/** The start of the day in the time zone of the browser. */
export function parseDay(id: string) {
  const [year = 1970, month = 1, day = 1] = id.split("-").map(Number);
  return new Date(year, month - 1, day);
}

export function groupByDay(pages: History[]): HistoryDay[] {
  const totals = new Map(
    pages.flatMap((page) => page.days.map((day) => [day._id, day] as const)),
  );
  const days: HistoryDay[] = [];
  for (const play of pages.flatMap((page) => page.plays)) {
    const last = days.at(-1);
    if (last?.id === play.day) {
      last.plays.push(play);
    } else {
      days.push({ id: play.day, total: totals.get(play.day), plays: [play] });
    }
  }
  return days;
}

/**
 * Where the next page starts. A plain offset from the top would show plays
 * twice when new ones arrive, and becomes slow far back in the history.
 * Several plays can have the same time, so the ones already shown are skipped.
 */
export function nextCursor(plays: Play[], end: Date) {
  const last = plays.at(-1);
  if (!last) {
    return { end, offset: 0 };
  }
  return {
    // The end of the range is not part of it.
    end: new Date(new Date(last.played_at).getTime() + 1),
    offset: plays.filter((play) => play.played_at === last.played_at).length,
  };
}
