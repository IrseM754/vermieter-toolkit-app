/**
 * Core vs. reference on RANDOM scenarios (all weighted keys incl. heatingSplit, negative amounts,
 * own use, received advances). Complements the fixed golden cases: any disagreement is a bug in one
 * of the two implementations.
 */
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { statementInputSchema } from '../../src/core/domain';
import { computeStatement } from '../../src/core/statement';
import { arbUnitTenancies, year } from '../builders';
import { referenceStatement, type RefInput } from './reference';

const units = [
  { id: 'u1', label: 'A', areaCentiM2: 5321, mea: 211 },
  { id: 'u2', label: 'B', areaCentiM2: 7777, mea: 389 },
  { id: 'u3', label: 'C', areaCentiM2: 4404, mea: 400 },
];

const arbKey = fc.oneof(
  // Placeholder: turned into readings for the generated tenancies below (T-22.13a)
  fc.record({ type: fc.constant('readings' as const), seed: fc.nat(1000) }),
  fc.constant({ type: 'area' as const }),
  fc.constant({ type: 'units' as const }),
  fc.constant({ type: 'mea' as const }),
  fc.constant({ type: 'persons' as const }),
  fc.record({
    type: fc.constant('consumption' as const),
    byUnit: fc.record({ u1: fc.nat(500), u2: fc.nat(500), u3: fc.integer({ min: 1, max: 500 }) }),
  }),
  fc.record({
    type: fc.constant('customRatio' as const),
    byUnit: fc.record({ u1: fc.nat(9), u2: fc.nat(9), u3: fc.integer({ min: 1, max: 9 }) }),
  }),
  fc.record({ type: fc.constant('direct' as const), unitId: fc.constantFrom('u1', 'u2', 'u3') }),
  fc.record({
    type: fc.constant('heatingSplit' as const),
    consumptionPercent: fc.integer({ min: 0, max: 100 }),
    byUnit: fc.record({ u1: fc.nat(500), u2: fc.nat(500), u3: fc.integer({ min: 1, max: 500 }) }),
  }),
);

const arbItems = fc.array(
  fc.record({
    amount: fc.integer({ min: -200_000, max: 5_000_000 }),
    key: arbKey,
    category: fc.constantFrom('grundsteuer', 'wasserversorgung', 'heizung', 'verwaltung'),
    agreedInLease: fc.boolean(),
    labourPercent: fc.option(fc.integer({ min: 0, max: 100 })),
  }),
  { minLength: 1, maxLength: 6 },
);

/** A reading for every billed tenancy (and the landlord), values derived from the seed. */
function readingsKey(
  seed: number,
  tenancies: readonly {
    id: string;
    start: string;
    end: string | null;
    ownUse?: boolean | undefined;
  }[],
  period: { start: string; end: string },
) {
  const billed = tenancies.filter(
    (t) => t.ownUse !== true && t.start <= period.end && (t.end === null || t.end >= period.start),
  );
  return {
    type: 'consumptionByParty' as const,
    readings: [
      ...billed.map((t, i) => ({
        party: { kind: 'tenancy' as const, tenancyId: t.id },
        value: (((seed + 1) * (i + 3)) % 500) + (i === 0 ? 1 : 0),
      })),
      { party: { kind: 'landlord' as const }, value: seed % 7 },
    ],
    // T-44b: two out of three readings keys also split off an area part (0–100 %).
    ...(seed % 3 === 0 ? {} : { consumptionPercent: (seed * 7) % 101 }),
  };
}

describe('core and reference agree on random scenarios', () => {
  for (const period of [year(2024), { start: '2023-07-01', end: '2024-06-30' }] as const) {
    it(`period ${period.start}..${period.end}`, () => {
      fc.assert(
        fc.property(
          arbUnitTenancies('u1', period as never),
          arbUnitTenancies('u2', period as never),
          arbUnitTenancies('u3', period as never),
          arbItems,
          fc.boolean(),
          fc.nat(300_000),
          fc.option(fc.subarray(['grundsteuer', 'wasserversorgung', 'heizung'])),
          (t1, t2, t3, items, ownUseU1, received, leaseU2) => {
            // u2's tenancies may have a lease that passes on only some categories (T-22.4)
            const tenancies = [
              ...t1.map((t) => ({ ...t, ownUse: ownUseU1 })),
              ...t2.map((t) => (leaseU2 === null ? t : { ...t, agreedCategories: leaseU2 })),
              ...t3,
            ];
            const firstPaying = tenancies.find((t) => t.ownUse !== true);
            const raw = {
              property: {
                id: 'p',
                name: 'Musterhaus',
                street: 'Musterstraße 1',
                zip: '12345',
                city: 'Musterstadt',
                units,
              },
              period,
              tenancies,
              costItems: items.map(({ labourPercent, ...it }, i) => ({
                id: `c${String(i)}`,
                label: `K${String(i)}`,
                ...it,
                key:
                  it.key.type === 'readings' ? readingsKey(it.key.seed, tenancies, period) : it.key,
                // LR-09 labour part: a share of the absolute amount, so it never exceeds the item
                ...(labourPercent === null
                  ? {}
                  : {
                      householdServicesLabour: Math.floor(
                        (Math.abs(it.amount) * labourPercent) / 100,
                      ),
                    }),
              })),
              ...(firstPaying ? { advancesReceived: { [firstPaying.id]: received } } : {}),
            };
            const input = statementInputSchema.parse(raw);
            const core = computeStatement(input);
            let reference: ReturnType<typeof referenceStatement> | 'error';
            try {
              reference = referenceStatement(raw as unknown as RefInput);
            } catch {
              reference = 'error';
            }
            if (!core.ok) {
              // e.g. all weights zero for the persons key in an empty building: reference must fail too
              expect(reference).toBe('error');
              return;
            }
            expect(reference).not.toBe('error');
            if (reference === 'error') return;
            expect(core.landlordTotal).toBe(reference.landlordTotal);
            expect(
              core.tenancies.map((t) => ({
                tenancyId: t.tenancy.id,
                lines: Object.fromEntries(t.lines.map((l) => [l.costItemId, l.share as number])),
                totalShare: t.totalShare,
                advances: t.advances.credited,
                balance: t.balance,
                ...(t.householdServices.length > 0
                  ? {
                      householdServices: Object.fromEntries(
                        t.householdServices.map((h) => [h.costItemId, h.amount as number]),
                      ),
                    }
                  : {}),
              })),
            ).toEqual(reference.tenancies);
          },
        ),
        { numRuns: 150 },
      );
    });
  }
});
