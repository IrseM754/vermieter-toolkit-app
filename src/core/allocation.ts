/**
 * Largest-remainder allocation (CLAUDE.md §4): split an integer cent amount by integer weights so
 * that the parts always sum exactly to the total and each part is within one cent of its exact share.
 *
 * Weights are non-negative bigints. Callers express fractional quantities as integers in a fixed
 * unit (e.g. area in 1/100 m², area × days, person-days, MEA). Arithmetic is exact (no floats).
 */
import { cents, type Cents } from './money';

export class AllocationError extends Error {
  override name = 'AllocationError';
}

/**
 * Split `total` across `weights`.
 * - Each part is floor(total × w / W) plus at most one extra cent.
 * - Extra cents go to the largest remainders; ties are broken by lower index (deterministic).
 * - Negative totals (e.g. credits) are allocated by magnitude and then negated, so the result is
 *   symmetric: allocate(-x) = -allocate(x).
 * - A zero weight always receives exactly 0.
 * Throws if a weight is negative or all weights are zero.
 */
export function allocateByWeights(total: Cents, weights: readonly bigint[]): Cents[] {
  if (weights.length === 0) throw new AllocationError('No weights given');
  let weightSum = 0n;
  for (const w of weights) {
    if (w < 0n) throw new AllocationError('Weights must not be negative');
    weightSum += w;
  }
  if (weightSum === 0n) throw new AllocationError('All weights are zero');

  const negative = total < 0;
  const magnitude = BigInt(Math.abs(total));

  const floors: bigint[] = [];
  const remainders: bigint[] = [];
  let allocated = 0n;
  for (const w of weights) {
    const product = magnitude * w;
    floors.push(product / weightSum);
    remainders.push(product % weightSum);
    allocated += product / weightSum;
  }

  // 0 <= leftover < number of weights with a non-zero remainder
  let leftover = magnitude - allocated;
  const order = weights
    .map((_, index) => index)
    .sort((a, b) => {
      const ra = remainders[a] ?? 0n;
      const rb = remainders[b] ?? 0n;
      if (ra !== rb) return ra > rb ? -1 : 1;
      return a - b;
    });
  for (const index of order) {
    if (leftover === 0n) break;
    floors[index] = (floors[index] ?? 0n) + 1n;
    leftover -= 1n;
  }

  return floors.map((part) => cents(Number(negative ? -part : part)));
}

/** Convenience: weights as JS integers (must be safe, non-negative integers). */
export function allocateByIntegerWeights(total: Cents, weights: readonly number[]): Cents[] {
  return allocateByWeights(
    total,
    weights.map((w) => {
      if (!Number.isSafeInteger(w)) {
        throw new AllocationError(`Weight is not a safe integer: ${String(w)}`);
      }
      return BigInt(w);
    }),
  );
}
