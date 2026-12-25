/** Sums per key, for example the listening time per artist. */
export class Tally<K> extends Map<K, number> {
  total = 0;

  add(key: K, amount: number) {
    this.set(key, (this.get(key) ?? 0) + amount);
    this.total += amount;
  }

  /** Largest first. */
  ranked() {
    return [...this].sort((a, b) => b[1] - a[1]);
  }
}

export function tallyBy<T, K>(
  items: Iterable<T>,
  key: (item: T) => K | undefined,
  amount: (item: T) => number = () => 1,
) {
  const tally = new Tally<K>();
  for (const item of items) {
    const itemKey = key(item);
    if (itemKey !== undefined) {
      tally.add(itemKey, amount(item));
    }
  }
  return tally;
}

export function sumTallies<K>(tallies: Tally<K>[]) {
  const sum = new Tally<K>();
  for (const tally of tallies) {
    for (const [key, amount] of tally) {
      sum.add(key, amount);
    }
  }
  return sum;
}

// Stands for the shares below which a difference says nothing.
const SMOOTHING = 0.002;

/**
 * Ranks what is typical for a part of the history: played much in it, and
 * less in the rest. The score is the term of each key in the
 * Kullback-Leibler divergence between the part and the rest. So an all-time
 * favourite does not win each part, and neither does a single play.
 */
export function typicalOf<K>(part: Tally<K>, all: Tally<K>) {
  const restTotal = Math.max(1, all.total - part.total);
  return [...part]
    .map(([key, amount]) => {
      const share = amount / (part.total || 1);
      const restShare = ((all.get(key) ?? 0) - amount) / restTotal;
      return {
        key,
        amount,
        share,
        score: share * Math.log((share + SMOOTHING) / (restShare + SMOOTHING)),
      };
    })
    .sort((a, b) => b.score - a.score || b.amount - a.amount);
}
