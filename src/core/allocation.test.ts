import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { allocateByIntegerWeights, allocateByWeights, AllocationError } from './allocation';
import { cents } from './money';

const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);

describe('allocateByWeights examples', () => {
  it('splits evenly when possible', () => {
    expect(allocateByIntegerWeights(cents(300), [1, 1, 1])).toEqual([100, 100, 100]);
  });

  it('gives the extra cent to the largest remainder, ties to the lower index', () => {
    expect(allocateByIntegerWeights(cents(100), [1, 1, 1])).toEqual([34, 33, 33]);
    expect(allocateByIntegerWeights(cents(200), [1, 1, 1])).toEqual([67, 67, 66]);
  });

  it('handles area weights in 1/100 m2 (60.50, 45.25, 80.00)', () => {
    // Hand calculation, W = 18575, total 100000 cents:
    // 100000*6050/18575 = 32570 rem 12250; 100000*4525/18575 = 24360 rem 13000;
    // 100000*8000/18575 = 43068 rem 11900. Floors sum 99998 -> 2 leftover cents go to the
    // largest remainders: index 1 (13000), then index 0 (12250).
    expect(allocateByIntegerWeights(cents(100000), [6050, 4525, 8000])).toEqual([
      32571, 24361, 43068,
    ]);
  });

  it('a zero weight gets nothing', () => {
    expect(allocateByIntegerWeights(cents(101), [0, 1, 1])).toEqual([0, 51, 50]);
  });

  it('allocates zero', () => {
    expect(allocateByIntegerWeights(cents(0), [3, 5])).toEqual([0, 0]);
  });

  it('is symmetric for negative totals', () => {
    expect(allocateByIntegerWeights(cents(-100), [1, 1, 1])).toEqual([-34, -33, -33]);
  });

  it('handles very large weights exactly (bigint)', () => {
    const big = 10n ** 30n;
    expect(allocateByWeights(cents(1), [big, big + 1n])).toEqual([0, 1]);
  });

  it('rejects invalid weights', () => {
    expect(() => allocateByIntegerWeights(cents(1), [])).toThrow(AllocationError);
    expect(() => allocateByIntegerWeights(cents(1), [0, 0])).toThrow(AllocationError);
    expect(() => allocateByIntegerWeights(cents(1), [1, -1])).toThrow(AllocationError);
    expect(() => allocateByIntegerWeights(cents(1), [1.5])).toThrow(AllocationError);
  });
});

describe('allocateByWeights properties', () => {
  const arbTotal = fc.integer({ min: -1_000_000_000, max: 1_000_000_000 });
  const arbWeights = fc
    .array(fc.integer({ min: 0, max: 5_000_000 }), { minLength: 1, maxLength: 30 })
    .filter((ws) => ws.some((w) => w > 0));

  it('parts sum exactly to the total', () => {
    fc.assert(
      fc.property(arbTotal, arbWeights, (total, weights) => {
        expect(sum(allocateByIntegerWeights(cents(total), weights))).toBe(total);
      }),
    );
  });

  it('parts have the sign of the total (non-negative for non-negative totals)', () => {
    fc.assert(
      fc.property(arbTotal, arbWeights, (total, weights) => {
        for (const part of allocateByIntegerWeights(cents(total), weights)) {
          expect(Math.sign(part) * Math.sign(total)).toBeGreaterThanOrEqual(0);
        }
      }),
    );
  });

  it('each part is within one cent of its exact share', () => {
    fc.assert(
      fc.property(arbTotal, arbWeights, (total, weights) => {
        const parts = allocateByIntegerWeights(cents(total), weights);
        const W = BigInt(sum(weights));
        parts.forEach((part, i) => {
          // |part - total*w/W| < 1  <=>  |part*W - total*w| < W
          const diff = BigInt(part) * W - BigInt(total) * BigInt(weights[i] ?? 0);
          expect(diff < 0n ? -diff : diff).toBeLessThan(W);
        });
      }),
    );
  });

  it('zero weights get zero, and the result is deterministic', () => {
    fc.assert(
      fc.property(arbTotal, arbWeights, (total, weights) => {
        const a = allocateByIntegerWeights(cents(total), weights);
        expect(allocateByIntegerWeights(cents(total), weights)).toEqual(a);
        weights.forEach((w, i) => {
          if (w === 0) expect(a[i]).toBe(0);
        });
      }),
    );
  });

  it('a larger weight never gets less (monotonic)', () => {
    fc.assert(
      fc.property(fc.nat({ max: 1_000_000_000 }), arbWeights, (total, weights) => {
        const parts = allocateByIntegerWeights(cents(total), weights);
        weights.forEach((wi, i) => {
          weights.forEach((wj, j) => {
            if (wi > wj) expect(parts[i]).toBeGreaterThanOrEqual(parts[j] ?? 0);
          });
        });
      }),
    );
  });

  it('allocate(-x) = -allocate(x)', () => {
    fc.assert(
      fc.property(arbTotal, arbWeights, (total, weights) => {
        const pos = allocateByIntegerWeights(cents(total), weights);
        const neg = allocateByIntegerWeights(cents(-total), weights);
        expect(neg).toEqual(pos.map((p) => (p === 0 ? 0 : -p)));
      }),
    );
  });
});
