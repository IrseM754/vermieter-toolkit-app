import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { allocateCostItem } from './costAllocation';
import { partyKey, type DistributionKeyInput } from './domain';
import { buildOccupancy } from './occupancy';
import {
  arbUnitTenancies,
  makeCostItem,
  makeProperty,
  makeTenancy,
  year,
} from '../../tests/builders';

const property = makeProperty([
  { id: 'u1', areaCentiM2: 6000 },
  { id: 'u2', areaCentiM2: 4000 },
]);
const tenancies = [
  makeTenancy({ id: 'A', unitId: 'u1', start: '2020-01-01', persons: 2 }),
  makeTenancy({ id: 'B', unitId: 'u2', start: '2020-01-01', end: '2025-06-30', persons: 1 }),
];
const segments = buildOccupancy(property, tenancies, year(2025));
const ids = new Set(tenancies.map((t) => t.id));

function sharesOf(key: DistributionKeyInput, amount: number) {
  const result = allocateCostItem(makeCostItem({ id: 'c', amount, key }), property, segments, ids);
  if (!result.ok) throw new Error(JSON.stringify(result.problems));
  return Object.fromEntries(result.shares.map((s) => [partyKey(s.party), s.amount]));
}

describe('allocateCostItem examples (hand-calculated)', () => {
  it('area key: vacancy share stays with the landlord (LR-11)', () => {
    // weights: A 6000*365 = 2,190,000; B 4000*181 = 724,000; landlord 4000*184 = 736,000; W = 3,650,000
    // 1000.00 €: A = 600.00 exactly; B = 100000*724000/3650000 = 198.3561.. ; L = 201.6438..
    // floors 60000 + 19835 + 20164 = 99999 -> 1 cent to largest remainder (B .5616 vs L .4383) -> B
    expect(sharesOf({ type: 'area' }, 100000)).toEqual({
      'tenancy:A': 60000,
      'tenancy:B': 19836,
      landlord: 20164,
    });
  });

  it('persons key: vacancy has 0 persons, so the remaining tenants carry everything', () => {
    // A 730 person-days, B 181, landlord 0; W = 911. 500.00 €: A = 50000*730/911 = 40065.86.. ; B = 9934.13..
    expect(sharesOf({ type: 'persons' }, 50000)).toEqual({
      'tenancy:A': 40066,
      'tenancy:B': 9934,
      landlord: 0,
    });
  });

  it('direct key: all to one unit, split by days inside it', () => {
    // u2: B 181 days, landlord 184 days of 365. 365.00 €: B 181.00, L 184.00
    expect(sharesOf({ type: 'direct', unitId: 'u2' }, 36500)).toEqual({
      'tenancy:A': 0,
      'tenancy:B': 18100,
      landlord: 18400,
    });
  });

  it('negative amounts (e.g. a refund) are allocated symmetrically', () => {
    expect(sharesOf({ type: 'units' }, -730)).toEqual({
      'tenancy:A': -365,
      'tenancy:B': -181,
      landlord: -184,
    });
  });

  it('keeps segment components for the Rechenweg', () => {
    const result = allocateCostItem(
      makeCostItem({ id: 'c', amount: 100 }),
      property,
      segments,
      ids,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.totalWeight).toBe(3_650_000n);
    expect(result.shares[0]?.components.map((c) => c.segment.days)).toEqual([365]);
    expect(result.shares[0]?.weight).toBe(2_190_000n);
  });
});

describe('fixedAmounts (provider heating results)', () => {
  it('takes the amounts as given and merges duplicates', () => {
    const key: DistributionKeyInput = {
      type: 'fixedAmounts',
      amounts: [
        { party: { kind: 'tenancy', tenancyId: 'A' }, amount: 70000 },
        { party: { kind: 'tenancy', tenancyId: 'B' }, amount: 20000 },
        { party: { kind: 'landlord' }, amount: 9000 },
        { party: { kind: 'landlord' }, amount: 1000 },
      ],
    };
    expect(sharesOf(key, 100000)).toEqual({
      'tenancy:A': 70000,
      'tenancy:B': 20000,
      landlord: 10000,
    });
  });

  it('reports a mismatch with the item total and unknown tenancies', () => {
    const item = makeCostItem({
      id: 'h',
      amount: 1000,
      category: 'heizung',
      key: {
        type: 'fixedAmounts',
        amounts: [{ party: { kind: 'tenancy', tenancyId: 'ghost' }, amount: 999 }],
      },
    });
    const result = allocateCostItem(item, property, segments, ids);
    expect(result).toMatchObject({
      ok: false,
      problems: [
        { kind: 'fixedAmountsUnknownTenancy', tenancyId: 'ghost' },
        { kind: 'fixedAmountsMismatch', expected: 1000, actual: 999 },
      ],
    });
  });
});

describe('allocateCostItem problems', () => {
  it('passes weight problems through', () => {
    const result = allocateCostItem(
      makeCostItem({ id: 'c', amount: 100, key: { type: 'mea' } }),
      property,
      segments,
      ids,
    );
    expect(result.ok).toBe(false);
  });
});

describe('allocateCostItem properties', () => {
  const period = year(2024);
  const twoUnits = makeProperty([
    { id: 'u1', areaCentiM2: 5123, mea: 300 },
    { id: 'u2', areaCentiM2: 8877, mea: 700 },
  ]);
  const arbTenancies = fc
    .tuple(arbUnitTenancies('u1', period), arbUnitTenancies('u2', period))
    .map(([a, b]) => [...a, ...b]);
  const arbKey: fc.Arbitrary<DistributionKeyInput> = fc.oneof(
    fc.constant({ type: 'area' as const }),
    fc.constant({ type: 'units' as const }),
    fc.constant({ type: 'mea' as const }),
    fc.record({
      type: fc.constant('consumption' as const),
      byUnit: fc.record({
        u1: fc.integer({ min: 1, max: 9999 }),
        u2: fc.integer({ min: 0, max: 9999 }),
      }),
    }),
    fc.record({ type: fc.constant('direct' as const), unitId: fc.constantFrom('u1', 'u2') }),
  );
  const arbAmount = fc.integer({ min: -1_000_000, max: 10_000_000 });

  it('shares always sum exactly to the item amount', () => {
    fc.assert(
      fc.property(arbTenancies, arbKey, arbAmount, (ts, key, amount) => {
        const segs = buildOccupancy(twoUnits, ts, period);
        const result = allocateCostItem(
          makeCostItem({ id: 'c', amount, key }),
          twoUnits,
          segs,
          new Set(ts.map((t) => t.id)),
        );
        expect(result.ok).toBe(true);
        if (!result.ok) return;
        expect(result.shares.reduce((s, x) => s + x.amount, 0)).toBe(amount);
      }),
    );
  });

  it('area key: a tenant’s share does not depend on vacancy in other units (LR-11), within 1 cent', () => {
    fc.assert(
      fc.property(arbTenancies, fc.nat({ max: 10_000_000 }), (ts, amount) => {
        const item = makeCostItem({ id: 'c', amount, key: { type: 'area' } });
        const full = allocateCostItem(
          item,
          twoUnits,
          buildOccupancy(twoUnits, ts, period),
          new Set(ts.map((t) => t.id)),
        );
        // Remove all tenancies in u2 -> u2 becomes fully vacant.
        const onlyU1 = ts.filter((t) => t.unitId === 'u1');
        const reduced = allocateCostItem(
          item,
          twoUnits,
          buildOccupancy(twoUnits, onlyU1, period),
          new Set(onlyU1.map((t) => t.id)),
        );
        if (!full.ok || !reduced.ok) throw new Error('unexpected problem');
        for (const t of onlyU1) {
          const k = `tenancy:${t.id}`;
          const a = full.shares.find((s) => partyKey(s.party) === k)?.amount ?? 0;
          const b = reduced.shares.find((s) => partyKey(s.party) === k)?.amount ?? 0;
          expect(Math.abs(a - b)).toBeLessThanOrEqual(1);
        }
      }),
    );
  });
});

describe('heatingSplit key (review finding 3, T-22.3, LR-07)', () => {
  it('70 % by consumption, 30 % by area (hand-calculated)', () => {
    // Parts: 700,00 / 300,00.
    // Consumption weights (u1 300, u2 100 × days): A 109500, B 18100, L 18400 → W 146000
    //   A 52500 exactly; B 8678.08; L 8821.92 → leftover cent to L → 8678 / 8822
    // Area part: A 18000; B 5950.68; L 6049.32 → leftover cent to B → 5951 / 6049
    // Totals: A 705,00 · B 146,29 · L 148,71
    expect(
      sharesOf(
        { type: 'heatingSplit', consumptionPercent: 70, byUnit: { u1: 300, u2: 100 } },
        100000,
      ),
    ).toEqual({ 'tenancy:A': 70500, 'tenancy:B': 14629, landlord: 14871 });
  });

  it('carries both parts with their weights for the Rechenweg (T-54.2)', () => {
    const result = allocateCostItem(
      makeCostItem({
        id: 'h',
        amount: 100000,
        key: { type: 'heatingSplit', consumptionPercent: 70, byUnit: { u1: 300, u2: 100 } },
      }),
      property,
      segments,
      ids,
    );
    if (!result.ok) throw new Error('not ok');
    const b = result.shares.find((s) => partyKey(s.party) === 'tenancy:B');
    // Same numbers as above: B gets 86,78 from 700,00 (18100 of 146000) and 59,51 from 300,00
    // (4000 m² × 181 days = 724000 of 3650000 in centi-m²-days).
    expect(b?.parts).toEqual([
      {
        basis: 'consumption',
        partTotal: 70000,
        totalWeight: 146000n,
        weight: 18100n,
        amount: 8678,
      },
      { basis: 'area', partTotal: 30000, totalWeight: 3650000n, weight: 724000n, amount: 5951 },
    ]);
  });

  it('each heating-split share is within two cents of its exact share (property, T-54.18)', () => {
    fc.assert(
      fc.property(
        arbUnitTenancies('u1', year(2025)),
        arbUnitTenancies('u2', year(2025)),
        fc.integer({ min: 0, max: 10_000_000 }),
        fc.integer({ min: 0, max: 100 }),
        fc.integer({ min: 1, max: 1000 }),
        (t1, t2, amount, percent, consumption) => {
          const ts = [...t1, ...t2];
          const result = allocateCostItem(
            makeCostItem({
              id: 'h',
              amount,
              key: {
                type: 'heatingSplit',
                consumptionPercent: percent,
                byUnit: { u1: consumption, u2: consumption + 7 },
              },
            }),
            property,
            buildOccupancy(property, ts, year(2025)),
            new Set(ts.map((t) => t.id)),
          );
          if (!result.ok) return;
          for (const share of result.shares) {
            const parts = share.parts ?? [];
            const c = parts.find((p) => p.basis === 'consumption');
            const a = parts.find((p) => p.basis === 'area');
            if (!c || !a) continue;
            // exact = amount × (p/100 × cw/CW + (100−p)/100 × aw/AW), as one fraction
            const den = 100n * c.totalWeight * a.totalWeight;
            const num =
              BigInt(amount) *
              (BigInt(percent) * c.weight * a.totalWeight +
                BigInt(100 - percent) * a.weight * c.totalWeight);
            const diff = BigInt(share.amount) * den - num;
            expect((diff < 0n ? -diff : diff) < 2n * den).toBe(true);
          }
        },
      ),
    );
  });

  it('parts add up per party and per part (property, T-54.2)', () => {
    fc.assert(
      fc.property(
        arbUnitTenancies('u1', year(2025)),
        arbUnitTenancies('u2', year(2025)),
        fc.integer({ min: 0, max: 10_000_000 }),
        fc.integer({ min: 0, max: 100 }),
        fc.integer({ min: 1, max: 1000 }),
        (t1, t2, amount, percent, consumption) => {
          const p = property;
          const ts = [...t1, ...t2];
          const segs = buildOccupancy(p, ts, year(2025));
          const byUnit = { u1: consumption, u2: consumption + 7 };
          const result = allocateCostItem(
            makeCostItem({
              id: 'h',
              amount,
              key: { type: 'heatingSplit', consumptionPercent: percent, byUnit },
            }),
            p,
            segs,
            new Set(ts.map((t) => t.id)),
          );
          if (!result.ok) return;
          for (const share of result.shares) {
            const parts = share.parts ?? [];
            expect(parts.reduce((sum, part) => sum + part.amount, 0)).toBe(share.amount);
          }
          for (const basis of ['consumption', 'area'] as const) {
            const ofBasis = result.shares.flatMap((s) =>
              (s.parts ?? []).filter((x) => x.basis === basis),
            );
            const total = ofBasis[0]?.partTotal ?? 0;
            expect(ofBasis.reduce((sum, part) => sum + part.amount, 0)).toBe(total);
          }
        },
      ),
    );
  });

  it('reports missing consumption values', () => {
    const result = allocateCostItem(
      makeCostItem({
        id: 'h',
        amount: 100,
        key: { type: 'heatingSplit', consumptionPercent: 50, byUnit: { u1: 1 } },
      }),
      property,
      segments,
      ids,
    );
    expect(result.ok).toBe(false);
  });
});
