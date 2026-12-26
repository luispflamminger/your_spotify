/** One ID of a song or album that was played. */
export interface Candidate {
  id: string;
  /** Equal for all IDs that can belong together: main artist and name. */
  key: string;
  /** Plays of all users. */
  plays: number;
  /** Plays of other IDs count for this one already. */
  isMain: boolean;
}

/** A new main ID needs so many times the plays of the present one. */
const TAKEOVER = 1.5;

export const normaliseName = (name: string) =>
  name
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[‘’‚‛′`´]/g, "'")
    .replace(/[“”„‟″«»]/g, '"')
    .replace(/\s+/g, " ")
    .trim();

const isLocal = (id: string) => id.startsWith("local-");

const score = ({ plays, isMain }: Candidate) =>
  isMain ? plays * TAKEOVER : plays;

/** The order in which IDs can become the main one of their group. */
const byPreference = (a: Candidate, b: Candidate) =>
  score(b) - score(a) ||
  Number(a.isMain) - Number(b.isMain) ||
  Number(isLocal(a.id)) - Number(isLocal(b.id)) ||
  (a.id < b.id ? -1 : 1);

/**
 * Finds the IDs that are the same song or album. Each one is compared with the
 * main ID of a group only, so that small differences cannot add up over a
 * chain. Returns the main ID of each other member.
 */
export function findMainIds<T extends Candidate>(
  candidates: T[],
  belongs: (candidate: T, main: T) => boolean,
) {
  const mainIds = new Map<string, string>();
  for (const sameKey of Map.groupBy(candidates, ({ key }) => key).values()) {
    const mains: T[] = [];
    for (const candidate of sameKey.toSorted(byPreference)) {
      const main = mains.find((entry) => belongs(candidate, entry));
      if (main) {
        mainIds.set(candidate.id, main.id);
      } else {
        mains.push(candidate);
      }
    }
  }
  return mainIds;
}
