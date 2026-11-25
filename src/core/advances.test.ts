import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { summarizeAdvances } from './advances';
import {
  arbUnitTenancies,
  makeCostItem,
  makeProperty,
  makeTenancy,
  year,
} from '../../tests/builders';
import { cents } from './money';
import { computeStatement } from './statement';

describe('summarizeAdvances', () => {
  it('full year, one level: 12 × monthly', () => {
    const t = makeTenancy({ id: 't', unitId: 'u1', start: '2020-01-01', advances: 15000 });
    const s = summarizeAdvances(t, year(2025));
    expect(s.scheduled).toBe(180000);
    expect(s.credited).toBe(180000);
    expect(s.source).toBe('scheduled');
    expect(s.months).toHaveLength(12);
  });

  it('change of advance level on the 1st of a month', () => {
    const t = makeTenancy({
      id: 't',
      unitId: 'u1',
      start: '2020-01-01',
      advances: [
        { from: '2020-01-01', monthly: 10000 },
        { from: '2025-07-01', monthly: 12000 },
      ],
    });
    // 6 × 100 + 6 × 120 = 1320.00
    expect(summarizeAdvances(t, year(2025)).scheduled).toBe(132000);
  });

  it('tenancy starting mid-month: partial month pro rata by days', () => {
    // 2025-03-16..2025-12-31: March 16/31 × 100.00 = 51.6129.. -> 51.61; Apr–Dec 9 × 100 = 900
    const t = makeTenancy({ id: 't', unitId: 'u1', start: '2025-03-16', advances: 10000 });
    const s = summarizeAdvances(t, year(2025));
    expect(s.months[0]).toEqual({
      month: '2025-03',
      coveredDays: 16,
      daysInMonth: 31,
      amount: 5161,
    });
    expect(s.scheduled).toBe(95161);
  });

  it('tenancy ending mid-month in a leap February', () => {
    // 2024-01-01..2024-02-14: Jan 80.00; Feb 14/29 × 80.00 = 38.62..; total 118.62
    const t = makeTenancy({
      id: 't',
      unitId: 'u1',
      start: '2023-01-01',
      end: '2024-02-14',
      advances: 8000,
    });
    expect(summarizeAdvances(t, year(2024)).scheduled).toBe(11862);
  });

  it('mid-month level change splits the month by days', () => {
    // Jan: 15 days at 100.00 € and 16 days at 131.00 €:
    // (10000 × 15 + 13100 × 16) / 31 = 359600 / 31 = 11600 cents exactly
    const t = makeTenancy({
      id: 't',
      unitId: 'u1',
      start: '2025-01-01',
      end: '2025-01-31',
      advances: [
        { from: '2025-01-01', monthly: 10000 },
        { from: '2025-01-16', monthly: 13100 },
      ],
    });
    expect(summarizeAdvances(t, year(2025)).scheduled).toBe(11600);
  });

  it('rounds half up', () => {
    // 1 day of a 30-day month at 0.15 € = 0.5 cent -> 1 cent
    const t = makeTenancy({
      id: 't',
      unitId: 'u1',
      start: '2025-04-30',
      end: '2025-04-30',
      advances: 15,
    });
    expect(summarizeAdvances(t, year(2025)).scheduled).toBe(1);
  });

  it('tenancy outside the period has no advances', () => {
    const t = makeTenancy({
      id: 't',
      unitId: 'u1',
      start: '2020-01-01',
      end: '2023-12-31',
      advances: 10000,
    });
    const s = summarizeAdvances(t, year(2025));
    expect(s.scheduled).toBe(0);
    expect(s.months).toEqual([]);
  });

  it('non-calendar period across a year boundary', () => {
    const t = makeTenancy({ id: 't', unitId: 'u1', start: '2020-01-01', advances: 10000 });
    const s = summarizeAdvances(t, { start: '2024-07-01', end: '2025-06-30' } as never);
    expect(s.months.map((m) => m.month)).toEqual([
      '2024-07',
      '2024-08',
      '2024-09',
      '2024-10',
      '2024-11',
      '2024-12',
      '2025-01',
      '2025-02',
      '2025-03',
      '2025-04',
      '2025-05',
      '2025-06',
    ]);
    expect(s.scheduled).toBe(120000);
  });

  it('uses the received amount when the statement provides one', () => {
    const t = makeTenancy({ id: 't', unitId: 'u1', start: '2020-01-01', advances: 10000 });
    const s = summarizeAdvances(t, year(2025), cents(90000));
    expect(s.scheduled).toBe(120000);
    expect(s.credited).toBe(90000);
    expect(s.source).toBe('override');
  });

  it('a received amount for one statement does not affect another year (review finding 8)', () => {
    const t = makeTenancy({ id: 't', unitId: 'u1', start: '2020-01-01', advances: 10000 });
    const input2025 = {
      property: makeProperty([{ id: 'u1' }]),
      period: year(2025),
      tenancies: [t],
      costItems: [makeCostItem({ id: 'c', amount: 100000 })],
      advancesReceived: { t: cents(50000) },
    };
    const r2025 = computeStatement(input2025);
    const r2026 = computeStatement({ ...input2025, period: year(2026), advancesReceived: {} });
    expect(r2025.ok && r2025.tenancies[0]?.advances.credited).toBe(50000);
    expect(r2026.ok && r2026.tenancies[0]?.advances.credited).toBe(120000);
  });
});

describe('summarizeAdvances properties', () => {
  it('each month is between 0 and the highest level, and full months with one level are exact', () => {
    fc.assert(
      fc.property(arbUnitTenancies('u1', year(2024)), (tenancies) => {
        for (const t of tenancies) {
          const s = summarizeAdvances(t, year(2024));
          const maxLevel = Math.max(...t.advancePayments.map((a) => a.monthly));
          for (const m of s.months) {
            expect(m.amount).toBeGreaterThanOrEqual(0);
            expect(m.amount).toBeLessThanOrEqual(maxLevel);
          }
          expect(s.months.reduce((sum, m) => sum + m.amount, 0)).toBe(s.scheduled);
          if (t.advancePayments.length === 1) {
            const level = t.advancePayments[0]?.monthly ?? 0;
            for (const m of s.months)
              if (m.coveredDays === m.daysInMonth) expect(m.amount).toBe(level);
          }
        }
      }),
    );
  });
});
