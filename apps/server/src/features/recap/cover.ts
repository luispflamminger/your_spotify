import { findPeak, hoursOfDay } from "./habits";
import { History, Play } from "./history";
import { Bucket } from "./period";
import { splitIntoBuckets } from "./race";
import { Metric, rank, tally, topKey } from "./ranking";
import { RecapCover } from "./types";

const COVER_ARTISTS = 4;

/** The data of the generated cover: size, time of day and artist per tile. */
export function buildCover(
  history: History,
  plays: Play[],
  buckets: Bucket[],
  metric: Metric,
): RecapCover {
  const tiles = splitIntoBuckets(plays, buckets).map((inside, index) => ({
    key: buckets[index]!.key,
    plays: inside,
    artist: topKey(inside, (play) => play.artist, metric),
  }));
  // Artists who lead the most tiles give the colours, then the most played.
  const leads = new Map<string, number>();
  for (const { artist } of tiles) {
    if (artist) {
      leads.set(artist, (leads.get(artist) ?? 0) + 1);
    }
  }
  const artists = rank(tally(plays, (play) => play.artist).values(), metric)
    .map(({ key }) => key)
    .sort((a, b) => (leads.get(b) ?? 0) - (leads.get(a) ?? 0))
    .slice(0, COVER_ARTISTS);

  return {
    tiles: tiles.map(({ key, plays: inside, artist }) => {
      const position = artist ? artists.indexOf(artist) : -1;
      return {
        key,
        ms: inside.reduce((sum, play) => sum + play.ms, 0),
        hour: inside.length
          ? // The middle of the three strongest hours.
            (findPeak(hoursOfDay(inside, history.zone)).hour + 1) % 24
          : null,
        artist: position === -1 ? null : position,
      };
    }),
    artists: artists.map((id) => {
      const { name, images } = history.artists.get(id)!;
      return { name, images };
    }),
  };
}
