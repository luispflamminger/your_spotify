import {
  InfosModel,
  LibraryPlaylistModel,
  TrackModel,
} from "../../database/Models";

const SESSION_GAP_MS = 30 * 60 * 1000;
/** Plays that are further apart in a session say little about each other. */
const WINDOW = 5;
const MAX_NEIGHBOURS = 25;
const MIN_TOGETHER = 3;
// A playlist with hundreds of songs is a collection, not a style.
const MAX_PLAYLIST_ARTISTS = 150;

export type Associations = Map<string, Map<string, number>>;

/** Counts how often two items occur together. */
export class PairCounter {
  private readonly pairs = new Map<string, Map<string, number>>();
  private readonly totals = new Map<string, number>();

  add(a: string, b: string, weight: number) {
    if (a === b) {
      return;
    }
    for (const [from, to] of [
      [a, b],
      [b, a],
    ] as const) {
      const row = this.pairs.get(from) ?? new Map<string, number>();
      row.set(to, (row.get(to) ?? 0) + weight);
      this.pairs.set(from, row);
      this.totals.set(from, (this.totals.get(from) ?? 0) + weight);
    }
  }

  /**
   * The strongest partners of each item, with scores from 0 to 1. The score
   * is the cosine of the counts, so that items which are played with
   * everything do not win.
   */
  associations({
    minTogether,
    maxPartners,
  }: {
    minTogether: number;
    maxPartners: number;
  }): Associations {
    const result: Associations = new Map();
    for (const [item, row] of this.pairs) {
      const partners = [...row]
        .filter(([, count]) => count >= minTogether)
        .map(([partner, count]): [string, number] => [
          partner,
          count / Math.sqrt(this.totals.get(item)! * this.totals.get(partner)!),
        ])
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .slice(0, maxPartners);
      if (partners.length > 0) {
        result.set(item, new Map(partners));
      }
    }
    return result;
  }
}

/**
 * Which artists the users play together: in the same listening session, or
 * in one playlist.
 */
export async function getArtistAssociations(): Promise<Associations> {
  const counter = new PairCounter();

  const plays = InfosModel.find(
    {},
    { _id: 0, owner: 1, played_at: 1, primaryArtistId: 1 },
  )
    .sort({ played_at: 1 })
    .lean()
    .cursor({ batchSize: 5000 });
  const sessions = new Map<string, { last: number; artists: string[] }>();
  for await (const { owner, played_at, primaryArtistId } of plays) {
    const key = String(owner);
    const time = played_at.getTime();
    let session = sessions.get(key);
    if (!session || time - session.last > SESSION_GAP_MS) {
      session = { last: time, artists: [] };
      sessions.set(key, session);
    }
    session.last = time;
    for (const [distance, artist] of session.artists.entries()) {
      counter.add(primaryArtistId, artist, 1 / (distance + 1));
    }
    session.artists = [primaryArtistId, ...session.artists].slice(0, WINDOW);
  }

  const playlists = await LibraryPlaylistModel.find(
    { removedAt: null, "items.0": { $exists: true } },
    { _id: 0, "items.id": 1 },
  ).lean();
  const tracks = await TrackModel.find(
    {
      id: {
        $in: [
          ...new Set(
            playlists.flatMap((list) => list.items!.map((item) => item.id)),
          ),
        ],
      },
    },
    { _id: 0, id: 1, artists: 1 },
  ).lean();
  const artistByTrack = new Map(
    tracks.map((track) => [track.id, track.artists[0]!]),
  );
  for (const { items } of playlists) {
    const artists = [
      ...new Set(
        items!
          .map((item) => artistByTrack.get(item.id))
          .filter((id) => id !== undefined),
      ),
    ];
    if (artists.length > MAX_PLAYLIST_ARTISTS) {
      continue;
    }
    // Small playlists are more focused.
    const weight = 10 / Math.max(10, artists.length);
    for (const [index, artist] of artists.entries()) {
      for (const other of artists.slice(index + 1)) {
        counter.add(artist, other, weight);
      }
    }
  }
  return counter.associations({
    minTogether: MIN_TOGETHER,
    maxPartners: MAX_NEIGHBOURS,
  });
}
