import { MusicContext, Plays } from "./context";

export const SESSION_GAP_MS = 30 * 60 * 1000;
/** Songs further apart in a session have little to do with each other. */
const WINDOW = 6;

/**
 * Which songs were played shortly before or after the given songs. The
 * result is a score per song: 1 / distance, summed up over all plays.
 */
export function playedNear(plays: Plays, songIds: Set<string>) {
  const wanted = new Set(
    plays.songIds.flatMap((id, index) => (songIds.has(id) ? [index] : [])),
  );
  const scores = new Map<string, number>();
  if (wanted.size === 0) {
    return scores;
  }
  const add = (position: number, distance: number) => {
    const song = plays.songs[position]!;
    if (!wanted.has(song)) {
      const id = plays.songIds[song]!;
      scores.set(id, (scores.get(id) ?? 0) + 1 / distance);
    }
  };
  for (const [position, song] of plays.songs.entries()) {
    if (!wanted.has(song)) {
      continue;
    }
    for (const direction of [-1, 1]) {
      let time = plays.times[position]!;
      for (let distance = 1; distance <= WINDOW; distance += 1) {
        const next = position + direction * distance;
        const nextTime = plays.times[next];
        if (
          nextTime === undefined ||
          Math.abs(nextTime - time) > SESSION_GAP_MS
        ) {
          break;
        }
        add(next, distance);
        time = nextTime;
      }
    }
  }
  return scores;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Converts times to local ones, as if the local time was UTC. Asking `Intl`
 * once per day is enough and much faster than once per play.
 */
export function createLocalTime(timeZone: string) {
  const format = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
  });
  const offsets = new Map<number, number>();
  return (time: number) => {
    const day = Math.floor(time / DAY_MS);
    let offset = offsets.get(day);
    if (offset === undefined) {
      // Clocks change at night: noon has the offset of most of the day.
      const noon = day * DAY_MS + DAY_MS / 2;
      const parts = Object.fromEntries(
        format.formatToParts(noon).map(({ type, value }) => [type, +value]),
      );
      offset =
        Date.UTC(
          parts.year!,
          parts.month! - 1,
          parts.day!,
          parts.hour!,
          parts.minute!,
        ) - noon;
      offsets.set(day, offset);
    }
    return new Date(time + offset);
  };
}

/** The user's playlists that have one of the songs. */
export const playlistsWith = (
  context: Pick<MusicContext, "playlists">,
  songIds: Set<string>,
) =>
  context.playlists.filter((playlist) =>
    playlist.items.some((item) => songIds.has(item.id)),
  );
