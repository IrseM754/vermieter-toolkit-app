import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { daysInclusive } from './dates';
import { buildOccupancy } from './occupancy';
import { computeWeights, type WeightedKey } from './weights';
import { arbUnitTenancies, makeProperty, makeTenancy, year } from '../../tests/builders';

// Two units: u1 60,00 m² (MEA 400), u2 40,00 m² (MEA 600).
// u1: tenant A all of 2025 (2 persons). u2: tenant B until 30.06. (1 person), vacant afterwards.
const property = makeProperty(
  [
    { id: 'u1', areaCentiM2: 6000, mea: 400 },
    { id: 'u2', areaCentiM2: 4000, mea: 600 },
  ],
  1000,
);
const tenancies = [
  makeTenancy({ id: 'A', unitId: 'u1', start: '2020-01-01', persons: 2 }),
  makeTenancy({ id: 'B', unitId: 'u2', start: '2020-01-01', end: '2025-06-30', persons: 1 }),
];
const segments = buildOccupancy(property, tenancies, year(2025));
// segments: u1/A 365 days, u2/B 181 days, u2/landlord 184 days

function weightsOf(key: WeightedKey) {
  const result = computeWeights(key, property, segments);
  if (!result.ok) throw new Error(JSON.stringify(result.problems));
  return result.weights.map((w) => [w.segment.party.kind, w.quantity, w.weight]);
}

describe('computeWeights', () => {
  it('area × days', () => {
    expect(weightsOf({ type: 'area' })).toEqual([
      ['tenancy', 6000n, 6000n * 365n],
      ['tenancy', 4000n, 4000n * 181n],
      ['landlord', 4000n, 4000n * 184n],
    ]);
  });

  it('persons × days, vacancy counts 0 (LR-11)', () => {
    expect(weightsOf({ type: 'persons' })).toEqual([
      ['tenancy', 2n, 730n],
      ['tenancy', 1n, 181n],
      ['landlord', 0n, 0n],
    ]);
  });

  it('units × days', () => {
    expect(weightsOf({ type: 'units' })).toEqual([
      ['tenancy', 1n, 365n],
      ['tenancy', 1n, 181n],
      ['landlord', 1n, 184n],
    ]);
  });

  it('MEA × days', () => {
    expect(weightsOf({ type: 'mea' })).toEqual([
      ['tenancy', 400n, 146000n],
      ['tenancy', 600n, 108600n],
      ['landlord', 600n, 110400n],
    ]);
  });

  it('consumption × days', () => {
    expect(weightsOf({ type: 'consumption', byUnit: { u1: 90, u2: 30 } })).toEqual([
      ['tenancy', 90n, 32850n],
      ['tenancy', 30n, 5430n],
      ['landlord', 30n, 5520n],
    ]);
  });

  it('direct: only the chosen unit, split by days', () => {
    expect(weightsOf({ type: 'direct', unitId: 'u2' })).toEqual([
      ['tenancy', 0n, 0n],
      ['tenancy', 1n, 181n],
      ['landlord', 1n, 184n],
    ]);
  });

  it('custom ratio × days', () => {
    expect(weightsOf({ type: 'customRatio', byUnit: { u1: 3, u2: 1 } })).toEqual([
      ['tenancy', 3n, 1095n],
      ['tenancy', 1n, 181n],
      ['landlord', 1n, 184n],
    ]);
  });

  it('total is the sum of weights', () => {
    const result = computeWeights({ type: 'units' }, property, segments);
    expect(result.ok && result.total).toBe(730n);
  });
});

describe('computeWeights problems', () => {
  it('reports missing MEA per unit once', () => {
    const noMea = makeProperty([{ id: 'u1', mea: 10 }, { id: 'u2' }]);
    const segs = buildOccupancy(
      noMea,
      [
        makeTenancy({ id: 'x', unitId: 'u2', start: '2025-01-01', end: '2025-03-31' }),
        makeTenancy({ id: 'y', unitId: 'u2', start: '2025-04-01' }),
      ],
      year(2025),
    );
    expect(computeWeights({ type: 'mea' }, noMea, segs)).toEqual({
      ok: false,
      problems: [{ kind: 'missingMea', unitId: 'u2' }],
    });
  });

  it('reports units missing from consumption / ratio keys and unknown units', () => {
    expect(
      computeWeights({ type: 'consumption', byUnit: { u1: 5, ghost: 1 } }, property, segments),
    ).toEqual({
      ok: false,
      problems: [
        { kind: 'unknownUnitInKey', unitId: 'ghost' },
        { kind: 'missingUnitValue', keyType: 'consumption', unitId: 'u2' },
      ],
    });
    expect(computeWeights({ type: 'direct', unitId: 'ghost' }, property, segments)).toEqual({
      ok: false,
      problems: [{ kind: 'unknownUnitInKey', unitId: 'ghost' }],
    });
  });

  it('reports when all weights are zero (e.g. persons key in an empty building)', () => {
    const empty = buildOccupancy(property, [], year(2025));
    expect(computeWeights({ type: 'persons' }, property, empty)).toEqual({
      ok: false,
      problems: [{ kind: 'allWeightsZero', keyType: 'persons' }],
    });
  });
});

describe('computeWeights properties (T-22.11)', () => {
  const period = year(2024); // leap year: 366 days
  const periodDays = daysInclusive(period);
  const props = makeProperty([
    { id: 'u1', areaCentiM2: 5321, mea: 211 },
    { id: 'u2', areaCentiM2: 7777, mea: 789 },
  ]);
  const arbSegments = fc
    .tuple(arbUnitTenancies('u1', period), arbUnitTenancies('u2', period))
    .map(([a, b]) => buildOccupancy(props, [...a, ...b], period));
  const total = (key: WeightedKey, segs: ReturnType<typeof buildOccupancy>) => {
    const r = computeWeights(key, props, segs);
    if (!r.ok) throw new Error(JSON.stringify(r.problems));
    return r;
  };

  it('every unit contributes quantity × period days, however it is occupied', () => {
    fc.assert(
      fc.property(arbSegments, (segs) => {
        const days = BigInt(periodDays);
        expect(total({ type: 'area' }, segs).total).toBe((5321n + 7777n) * days);
        expect(total({ type: 'mea' }, segs).total).toBe((211n + 789n) * days);
        expect(total({ type: 'units' }, segs).total).toBe(2n * days);
        expect(total({ type: 'direct', unitId: 'u2' }, segs).total).toBe(days);
      }),
    );
  });

  it('weights are never negative and total is their sum', () => {
    fc.assert(
      fc.property(arbSegments, fc.nat(9), fc.nat(9), (segs, c1, c2) => {
        const r = total({ type: 'customRatio', byUnit: { u1: c1, u2: c2 + 1 } }, segs);
        for (const w of r.weights) expect(w.weight >= 0n).toBe(true);
        expect(r.weights.reduce((s, w) => s + w.weight, 0n)).toBe(r.total);
      }),
    );
  });
});
