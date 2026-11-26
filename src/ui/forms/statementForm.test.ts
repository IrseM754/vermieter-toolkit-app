import { describe, expect, it } from 'vitest';
import { isoDate } from '../../core/dates';
import { cents } from '../../core/money';
import { statementDraftSchema } from '../../storage/schema';
import fc from 'fast-check';
import { createSampleBackup } from '../../storage/sampleData';
import {
  copiedCostItems,
  correctionCopy,
  formToNewStatement,
  localToday,
  newStatementDefaults,
  overlappingStatements,
  previousStatement,
  statementTitle,
} from './statementForm';

describe('new statement form (T-43a)', () => {
  it('defaults to the previous calendar year', () => {
    expect(newStatementDefaults(isoDate('2026-03-15'), 'p1')).toEqual({
      propertyId: 'p1',
      start: '01.01.2025',
      end: '31.12.2025',
    });
  });

  it('titles calendar years by year, other periods by dates', () => {
    expect(statementTitle({ start: isoDate('2025-01-01'), end: isoDate('2025-12-31') })).toBe(
      'Abrechnung 2025',
    );
    expect(statementTitle({ start: isoDate('2024-07-01'), end: isoDate('2025-06-30') })).toBe(
      'Abrechnung 01.07.2024 – 30.06.2025',
    );
    expect(statementTitle({ start: isoDate('2025-01-01'), end: isoDate('2025-06-30') })).toBe(
      'Abrechnung 01.01.2025 – 30.06.2025',
    );
  });

  it('creates a valid empty draft', () => {
    const result = formToNewStatement(
      { propertyId: 'p1', start: '01.07.2024', end: '30.06.2025' },
      's1',
    );
    expect(result).toEqual({
      ok: true,
      draft: {
        id: 's1',
        propertyId: 'p1',
        title: 'Abrechnung 01.07.2024 – 30.06.2025',
        period: { start: '2024-07-01', end: '2025-06-30' },
        costItems: [],
        status: 'draft',
      },
    });
    if (result.ok) expect(statementDraftSchema.parse(result.draft)).toEqual(result.draft);
  });

  it('reports German errors', () => {
    const errors = (start: string, end: string, propertyId = 'p1') => {
      const r = formToNewStatement({ propertyId, start, end }, 's1');
      return r.ok ? {} : r.errors;
    };
    expect(errors('2025-01-01', '31.12.2025')).toHaveProperty('start');
    expect(errors('01.01.2025', '31.12.2024').end).toBe(
      'Das Ende des Zeitraums liegt vor dem Beginn.',
    );
    expect(errors('01.01.2025', '31.12.2205').end).toMatch(/länger als zwei Jahre/);
    expect(errors('01.01.2025', '31.12.2025', '')).toHaveProperty('propertyId');
  });

  it('localToday uses the local calendar date', () => {
    expect(localToday(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
  });

  const stmt = (id: string, start: string, end: string, status: 'draft' | 'final' = 'draft') => ({
    id,
    propertyId: 'p1',
    title: id,
    period: { start: isoDate(start), end: isoDate(end) },
    costItems: [],
    status,
  });

  it('finds statements of the same property with an overlapping period (T-49.15)', () => {
    const existing = [
      stmt('a', '2025-01-01', '2025-12-31'),
      stmt('b', '2024-01-01', '2024-12-31'),
      { ...stmt('c', '2025-01-01', '2025-12-31'), propertyId: 'p2' },
    ];
    const ids = (start: string, end: string) =>
      overlappingStatements({ propertyId: 'p1', start, end }, existing).map((s) => s.id);
    expect(ids('01.07.2025', '30.06.2026')).toEqual(['a']);
    expect(ids('31.12.2024', '01.01.2025')).toEqual(['a', 'b']);
    expect(ids('01.01.2026', '31.12.2026')).toEqual([]);
    expect(ids('kaputt', '31.12.2026')).toEqual([]);
  });

  it('compares with the latest final statement before the period, else the latest draft', () => {
    const current = stmt('now', '2025-01-01', '2025-12-31');
    const final2023 = stmt('f23', '2023-01-01', '2023-12-31', 'final');
    const draft2024 = stmt('d24', '2024-01-01', '2024-12-31');
    const final2024 = stmt('f24', '2024-01-01', '2024-12-31', 'final');
    expect(previousStatement(current, [current, draft2024, final2023])?.id).toBe('f23');
    expect(previousStatement(current, [draft2024, final2024, final2023])?.id).toBe('f24');
    expect(previousStatement(current, [draft2024])?.id).toBe('d24');
    expect(previousStatement(current, [current])).toBeUndefined();
  });
});

describe('correction copy (T-45b)', () => {
  const sample = createSampleBackup(2025).statements[0];
  if (!sample) throw new Error('sample incomplete');
  const final = statementDraftSchema.parse({
    ...sample,
    status: 'final',
    finalizedOn: '2026-02-01',
    statementDate: '2026-02-01',
    advancesReceived: { t1: 90000 },
    letter: { intro: 'Hallo', closing: 'Gruß', householdServices: false },
    snapshot: { property: createSampleBackup(2025).properties[0], tenancies: [] },
  });

  it('is a valid draft with the same costs, payments and texts, without final data', () => {
    const copy = correctionCopy(final, 'copy-1');
    expect(statementDraftSchema.parse(copy)).toEqual(copy);
    expect(copy).toMatchObject({
      id: 'copy-1',
      status: 'draft',
      title: `${final.title} (Korrektur)`,
      period: final.period,
      costItems: final.costItems,
      advancesReceived: { t1: 90000 },
      letter: final.letter,
    });
    for (const gone of ['finalizedOn', 'statementDate', 'snapshot'] as const) {
      expect(copy[gone]).toBeUndefined();
    }
  });

  it('never exceeds the title limit (property)', () => {
    fc.assert(
      fc.property(fc.string({ minLength: 1, maxLength: 200 }), (title) => {
        const copy = correctionCopy({ ...final, title }, 'c');
        expect(copy.title.length).toBeLessThanOrEqual(200);
        expect(copy.title.startsWith(title.slice(0, 180))).toBe(true);
      }),
    );
  });
});

describe('cost items from last year (T-43d)', () => {
  const previous = createSampleBackup(2025).statements[0];
  if (!previous) throw new Error('sample incomplete');

  it('keeps category, label, key type and lease flag; clears amounts and yearly values', () => {
    let n = 0;
    const copied = copiedCostItems(previous, () => `new-${String(n++)}`);
    expect(copied).toHaveLength(previous.costItems.length);
    copied.forEach((item, i) => {
      const old = previous.costItems[i];
      if (!old) throw new Error('length');
      expect(item.id).toBe(`new-${String(i)}`);
      expect([item.category, item.label, item.key.type, item.agreedInLease]).toEqual([
        old.category,
        old.label,
        old.key.type,
        old.agreedInLease,
      ]);
      expect(item.amount).toBe(0);
      expect(item.householdServicesLabour).toBeUndefined();
      expect(item.consumptionSharePercent).toBeUndefined();
      if (item.key.type === 'fixedAmounts') {
        expect(item.key.amounts.length).toBeGreaterThan(0);
        expect(item.key.amounts.every((a) => a.amount === 0)).toBe(true);
      }
      if (item.key.type === 'consumption' || item.key.type === 'heatingSplit') {
        expect(item.key.byUnit).toEqual({});
      }
    });
    // still a valid statement draft
    expect(() =>
      statementDraftSchema.parse({ ...previous, id: 'x', costItems: copied }),
    ).not.toThrow();
  });

  it('never carries an amount over (property)', () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: -1_000_000, max: 10_000_000 }), { maxLength: 20 }),
        (amounts) => {
          const items = previous.costItems.map((c, i) => ({
            ...c,
            amount: cents(amounts[i] ?? c.amount),
          }));
          const copied = copiedCostItems({ ...previous, costItems: items }, () =>
            crypto.randomUUID(),
          );
          expect(copied.every((c) => c.amount === 0)).toBe(true);
        },
      ),
    );
  });
});
