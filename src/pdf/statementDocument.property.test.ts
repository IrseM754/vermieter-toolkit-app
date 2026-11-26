import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { isoDate } from '../core/dates';
import type { CostItem, DistributionKeyInput, Property } from '../core/domain';
import { parseEuro, sumCents, type Cents } from '../core/money';
import { computeStatement } from '../core/statement';
import { arbUnitTenancies, makeCostItem, makeProperty, year } from '../../tests/builders';
import { buildStatementDocument } from './statementDocument';

/**
 * T-54.11 (review M11): the LR-04 elements hold for generated statements and every computed key
 * type, not only for the demo data.
 */

const money = (text: string): Cents => {
  const parsed = parseEuro(text);
  if (!parsed.ok) throw new Error(`not an amount: ${text}`);
  return parsed.value;
};

const property: Property = {
  ...makeProperty(
    [
      { id: 'u1', areaCentiM2: 6000, mea: 600 },
      { id: 'u2', areaCentiM2: 4000, mea: 400 },
    ],
    1000,
  ),
  landlord: {
    name: 'Paula Beispiel',
    street: 'Beispielweg 2',
    zip: '54321',
    city: 'Beispielstadt',
  },
};

const KEYS: readonly DistributionKeyInput[] = [
  { type: 'area' },
  { type: 'persons' },
  { type: 'units' },
  { type: 'mea' },
  { type: 'consumption', byUnit: { u1: 37, u2: 11 } },
  { type: 'customRatio', byUnit: { u1: 2, u2: 1 } },
  { type: 'direct', unitId: 'u2' },
  { type: 'heatingSplit', consumptionPercent: 70, byUnit: { u1: 300, u2: 100 } },
];

describe('statement document over generated inputs (T-54.11)', () => {
  it('every row has total, key, basis and a calculation ending in its share; sums match', () => {
    let checked = 0;
    fc.assert(
      fc.property(
        arbUnitTenancies('u1', year(2025)),
        arbUnitTenancies('u2', year(2025)),
        fc.array(fc.integer({ min: 0, max: 5_000_000 }), {
          minLength: KEYS.length,
          maxLength: KEYS.length,
        }),
        (t1, t2, amounts) => {
          const costItems: CostItem[] = KEYS.map((key, i) =>
            makeCostItem({
              id: `c${String(i)}`,
              amount: amounts[i] ?? 0,
              label: `Position ${String(i)}`,
              key,
              ...(key.type === 'heatingSplit' ? { category: 'heizung' as const } : {}),
            }),
          );
          const period = year(2025);
          const result = computeStatement({
            property,
            period,
            tenancies: [...t1, ...t2],
            costItems,
          });
          if (!result.ok) return; // e.g. persons key with nobody living there
          for (const statement of result.tenancies) {
            const built = buildStatementDocument({
              statement,
              property,
              period,
              costItems,
              statementDate: isoDate('2026-02-15'),
            });
            expect(built.ok).toBe(true);
            if (!built.ok) continue;
            const doc = built.document;
            checked++;
            expect(doc.rows).toHaveLength(statement.lines.length);
            for (const row of doc.rows) {
              expect(row.total).toMatch(/ €$/); // LR-04 (a)
              expect(row.key.length).toBeGreaterThan(0); // (b)
              expect(row.basis.length).toBeGreaterThan(0);
              expect(row.calculation.endsWith(row.share)).toBe(true); // (c)
            }
            expect(sumCents(doc.rows.map((r) => money(r.share)))).toBe(money(doc.totalShare));
            expect(doc.advancesLabel).toMatch(/Vorauszahlungen/); // (d)
            expect(doc.result.length).toBeGreaterThan(0);
          }
        },
      ),
      { numRuns: 150 },
    );
    expect(checked).toBeGreaterThan(100); // not vacuous
  });
});
