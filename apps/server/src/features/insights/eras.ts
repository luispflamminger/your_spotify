import { Tally } from "./tally";

const MIN_ERA_MONTHS = 3;
/** How much clearer than the usual change from month to month a border is. */
const PENALTY = 2.8;

export interface MonthRange {
  /** Positions in the list of months, both included. */
  from: number;
  to: number;
}

interface MonthVector {
  weight: number;
  /** Length 1, so that the product of two months says how similar they are. */
  values: Map<string, number>;
}

function toVector(artists: Tally<string>, usualTotal: number): MonthVector {
  const total = artists.total || 1;
  return {
    // A month with little music says less, but a very long one not more.
    weight: Math.min(1, artists.total / usualTotal),
    // The root keeps one very dominant artist from hiding all others.
    values: new Map(
      [...artists].map(([id, amount]) => [id, Math.sqrt(amount / total)]),
    ),
  };
}

const median = (values: number[]) =>
  [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;

/** Sums of vectors, to get the spread inside any range of months. */
class RangeSpread {
  private readonly sum = new Map<string, number>();

  private weight = 0;

  private squares = 0;

  add({ weight, values }: MonthVector) {
    this.weight += weight;
    for (const [id, value] of values) {
      const before = this.sum.get(id) ?? 0;
      const after = before + value * weight;
      this.sum.set(id, after);
      this.squares += after * after - before * before;
    }
    return this;
  }

  /** Sum of the squared distances to the mean of the range. */
  get value() {
    return this.weight > 0 ? this.weight - this.squares / this.weight : 0;
  }
}

/**
 * Divides the months into eras: phases in which the same artists dominated.
 *
 * This is optimal change point detection. Each month is a vector of artist
 * shares; the borders are where the sum of the spreads inside the eras plus a
 * penalty for each era is smallest. The penalty comes from the data: the
 * usual change from one month to the next. So a listener who changes the
 * artists each month does not get an era for each month.
 */
export function findEras(months: Tally<string>[]): MonthRange[] {
  const count = months.length;
  const active = months
    .map((month) => month.total)
    .filter((total) => total > 0);
  if (count < 2 * MIN_ERA_MONTHS || active.length < 2 * MIN_ERA_MONTHS) {
    return count > 0 ? [{ from: 0, to: count - 1 }] : [];
  }
  const usualTotal = median(active);
  const vectors = months.map((month) => toVector(month, usualTotal));
  const changes = vectors
    .slice(1)
    .map(
      (vector, index) =>
        new RangeSpread().add(vectors[index]!).add(vector).value,
    )
    .filter((change) => change > 0);
  const penalty = PENALTY * median(changes);

  // best[i]: the lowest cost of the first i months; start[i]: where the last
  // era of that solution begins.
  const best = [0, ...Array<number>(count).fill(Infinity)];
  const start = Array<number>(count + 1).fill(0);
  for (let from = 0; from <= count - MIN_ERA_MONTHS; from += 1) {
    if (best[from] === Infinity) {
      continue;
    }
    const spread = new RangeSpread();
    for (let to = from; to < count; to += 1) {
      spread.add(vectors[to]!);
      const cost = best[from]! + spread.value + penalty;
      if (to - from + 1 >= MIN_ERA_MONTHS && cost < best[to + 1]!) {
        best[to + 1] = cost;
        start[to + 1] = from;
      }
    }
  }

  const eras: MonthRange[] = [];
  for (let end = count; end > 0; end = start[end]!) {
    eras.unshift({ from: start[end]!, to: end - 1 });
  }
  return eras;
}
