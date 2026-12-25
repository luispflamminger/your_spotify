import { InfosModel, TrackModel } from "../../database/Models";
import { isLocalId } from "../../spotify/localIds";

interface Candidate {
  id: string;
  album: string;
  artist: string;
  /** Listening time of all users. */
  ms: number;
}

const add = (sums: Map<string, number>, key: string, value: number) =>
  sums.set(key, (sums.get(key) ?? 0) + value);

/** Listening time of each track. */
export async function getListeningTimes() {
  const rows = await InfosModel.aggregate<{ _id: string; ms: number }>([
    {
      $group: {
        _id: "$id",
        ms: { $sum: { $ifNull: ["$msPlayed", "$durationMs"] } },
      },
    },
  ]);
  return new Map(rows.map((row) => [row._id, row.ms]));
}

/**
 * Picks the provisional tracks whose lookup completes the most listening
 * time. One lookup completes the track, and also gives the real artist and
 * album to all other tracks with the same names. So the first track of an
 * unknown artist is worth more than the second one.
 */
export async function pickTracksToLookUp(count: number) {
  const [times, tracks] = await Promise.all([
    getListeningTimes(),
    TrackModel.find(
      { provisional: true, lookedUpAt: { $exists: false } },
      { _id: 0, id: 1, album: 1, artists: 1 },
    ).lean(),
  ]);
  const localTimes = new Map<string, number>();
  const candidates = tracks.map((track): Candidate => {
    const candidate = {
      id: track.id,
      album: track.album,
      artist: track.artists[0] ?? "",
      ms: times.get(track.id) ?? 0,
    };
    for (const id of [candidate.album, candidate.artist]) {
      if (isLocalId(id)) {
        add(localTimes, id, candidate.ms);
      }
    }
    return candidate;
  });

  const value = ({ ms, album, artist }: Candidate) =>
    ms + (localTimes.get(album) ?? 0) + (localTimes.get(artist) ?? 0);
  // The value of a track only falls while others are picked. So the first
  // track whose old value is still right is the best one.
  const queue = candidates
    .map((candidate) => ({ candidate, value: value(candidate) }))
    .sort((a, b) => b.value - a.value);
  const picked: string[] = [];
  const delayed: typeof queue = [];
  let next = 0;
  while (picked.length < count) {
    const useDelayed =
      delayed.length > 0 &&
      (next >= queue.length || delayed[0]!.value >= queue[next]!.value);
    const entry = useDelayed ? delayed.shift() : queue[next++];
    if (!entry) {
      break;
    }
    const current = value(entry.candidate);
    if (current < entry.value) {
      insertByValue(delayed, { candidate: entry.candidate, value: current });
      continue;
    }
    picked.push(entry.candidate.id);
    localTimes.delete(entry.candidate.album);
    localTimes.delete(entry.candidate.artist);
  }
  return picked;
}

function insertByValue<T extends { value: number }>(list: T[], entry: T) {
  const index = list.findIndex((other) => other.value < entry.value);
  list.splice(index === -1 ? list.length : index, 0, entry);
}
