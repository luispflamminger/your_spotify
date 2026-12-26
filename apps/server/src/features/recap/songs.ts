import { Play } from "./history";
import { tally } from "./ranking";
import { DAY_MS } from "./time";

/** First play of each song, artist or other key. Plays must be sorted. */
export function firstPlays(plays: Play[], keyOf: (play: Play) => string) {
  const first = new Map<string, Play>();
  for (const play of plays) {
    const key = keyOf(play);
    if (!first.has(key)) {
      first.set(key, play);
    }
  }
  return first;
}

const LIGHTNING_MS = 3 * DAY_MS;

/**
 * The new song with the most plays in the first three days.
 *
 * @param isNew whether the first play of a song counts as a discovery
 */
export function findLightning(
  plays: Play[],
  firstBySong: Map<string, Play>,
  isNew: (first: Play) => boolean,
  minPlays: number,
) {
  const early = new Map<string, Play[]>();
  for (const play of plays) {
    const first = firstBySong.get(play.song)!;
    if (isNew(first) && play.at - first.at <= LIGHTNING_MS) {
      const list = early.get(play.song);
      if (list) {
        list.push(play);
      } else {
        early.set(play.song, [play]);
      }
    }
  }
  const totals = tally(plays, (play) => play.song);
  let best: { song: string; plays: Play[] } | undefined;
  for (const [song, list] of early) {
    const difference = list.length - (best?.plays.length ?? minPlays - 1);
    if (
      difference > 0 ||
      (difference === 0 &&
        best &&
        totals.get(song)!.plays > totals.get(best.song)!.plays)
    ) {
      best = { song, plays: list };
    }
  }
  return best && { ...best, total: totals.get(best.song)!.plays };
}

/** The song with the most plays on one day. */
export function findObsession(
  plays: Play[],
  minPlays: number,
  exclude?: string,
) {
  const byDay = new Map<string, Play[]>();
  let best: Play[] = [];
  for (const play of plays) {
    if (play.song === exclude) {
      continue;
    }
    const key = `${play.day} ${play.song}`;
    const list = byDay.get(key) ?? [];
    list.push(play);
    byDay.set(key, list);
    if (list.length > best.length) {
      best = list;
    }
  }
  return best.length >= minPlays ? best : undefined;
}

const MILESTONES = [1, 10, 25, 50, 100, 250, 500, 1000];

/** @param plays all plays of one song until the end of the period */
export function songMilestones(plays: Play[]) {
  return MILESTONES.filter((count) => count <= plays.length).map((count) => ({
    count,
    at: plays[count - 1]!.at,
  }));
}

/** How equally the plays are spread, from 0 (one song) to 1 (all the same). */
export function evenness(counts: number[]) {
  const sum = counts.reduce((a, b) => a + b, 0);
  if (counts.length < 2 || sum === 0) {
    return 0;
  }
  const entropy = counts.reduce((result, count) => {
    const share = count / sum;
    return share > 0 ? result - share * Math.log(share) : result;
  }, 0);
  return entropy / Math.log(counts.length);
}

/**
 * Albums that were played as albums: many plays, spread over the songs. One
 * hit does not make an album.
 */
export function rankAlbums(plays: Play[], minSongs: number) {
  const albums = new Map<string, Play[]>();
  for (const play of plays) {
    const list = albums.get(play.album);
    if (list) {
      list.push(play);
    } else {
      albums.set(play.album, [play]);
    }
  }
  return [...albums]
    .map(([album, albumPlays]) => {
      const songs = [...tally(albumPlays, (play) => play.song).values()].sort(
        (a, b) => b.plays - a.plays || b.ms - a.ms,
      );
      return {
        album,
        plays: albumPlays.length,
        ms: albumPlays.reduce((sum, play) => sum + play.ms, 0),
        songs: songs.length,
        favourite: songs[0]!.key,
        score: albumPlays.length * evenness(songs.map((song) => song.plays)),
      };
    })
    .filter((entry) => entry.songs >= minSongs)
    .sort((a, b) => b.score - a.score || (a.album < b.album ? -1 : 1));
}
