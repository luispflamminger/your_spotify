/** Logistic regression: learns how much each signal says about a match. */
export interface Model {
  /** The last weight is the constant term. */
  weights: number[];
}

export interface Example {
  signals: number[];
  matches: boolean;
}

const ROUNDS = 8;
/** Keeps weights small when there are only a few examples. */
const REGULARISATION = 1;

export const sigmoid = (value: number) => 1 / (1 + Math.exp(-value));

/** Solves `matrix * x = vector` by Gaussian elimination. */
function solve(matrix: Float64Array[], vector: Float64Array) {
  const size = vector.length;
  for (let column = 0; column < size; column += 1) {
    let pivot = column;
    for (let row = column + 1; row < size; row += 1) {
      if (Math.abs(matrix[row]![column]!) > Math.abs(matrix[pivot]![column]!)) {
        pivot = row;
      }
    }
    [matrix[column], matrix[pivot]] = [matrix[pivot]!, matrix[column]!];
    [vector[column], vector[pivot]] = [vector[pivot]!, vector[column]!];
    for (let row = column + 1; row < size; row += 1) {
      const factor = matrix[row]![column]! / matrix[column]![column]!;
      for (let i = column; i < size; i += 1) {
        matrix[row]![i]! -= factor * matrix[column]![i]!;
      }
      vector[row]! -= factor * vector[column]!;
    }
  }
  const result = new Float64Array(size);
  for (let row = size - 1; row >= 0; row -= 1) {
    let sum = vector[row]!;
    for (let i = row + 1; i < size; i += 1) {
      sum -= matrix[row]![i]! * result[i]!;
    }
    result[row] = sum / matrix[row]![row]!;
  }
  return result;
}

/** Newton's method: needs only a few rounds and gives the same result again. */
export function trainModel(examples: Example[]): Model {
  const size = (examples[0]?.signals.length ?? 0) + 1;
  const weights = new Float64Array(size);
  const row = new Float64Array(size).fill(1);
  for (let round = 0; round < ROUNDS; round += 1) {
    const slope = Float64Array.from(weights, (w) => -REGULARISATION * w);
    const curve = Array.from({ length: size }, (_, i) => {
      const line = new Float64Array(size);
      line[i] = REGULARISATION;
      return line;
    });
    for (const { signals, matches } of examples) {
      row.set(signals);
      let sum = 0;
      for (let i = 0; i < size; i += 1) {
        sum += weights[i]! * row[i]!;
      }
      const expected = sigmoid(sum);
      const error = Number(matches) - expected;
      const spread = expected * (1 - expected);
      for (let i = 0; i < size; i += 1) {
        slope[i]! += error * row[i]!;
        const scaled = spread * row[i]!;
        const line = curve[i]!;
        for (let j = 0; j < size; j += 1) {
          line[j]! += scaled * row[j]!;
        }
      }
    }
    const step = solve(curve, slope);
    for (let i = 0; i < size; i += 1) {
      weights[i]! += step[i]!;
    }
  }
  return { weights: [...weights] };
}

/** The probability of a match as a logit: 0 is even odds. */
export function score(model: Model, signals: number[]) {
  let sum = model.weights.at(-1)!;
  for (const [i, value] of signals.entries()) {
    sum += model.weights[i]! * value;
  }
  return sum;
}
