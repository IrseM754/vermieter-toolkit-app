import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { addDays, formatGermanDate, isoDate, makeDate } from '../../core/dates';
import { statementDeadline } from '../../core/validation';
import type { StatementDraft } from '../../storage/schema';
import {
  documentProblem,
  letterChanged,
  letterDateWarnings,
  parseOptionalDueDate,
  parseStatementDate,
  printedRules,
  statementDateField,
} from './pdfStepModel';

const draft: StatementDraft = {
  id: 's1',
  propertyId: 'p1',
  title: 'Abrechnung 2025',
  period: { start: isoDate('2025-01-01'), end: isoDate('2025-12-31') },
  costItems: [],
  status: 'draft',
};

describe('PDF step model (T-50b)', () => {
  it('prefills the stored letter date, else the finalising date, else today', () => {
    const today = isoDate('2026-02-01');
    expect(statementDateField(draft, today)).toBe('01.02.2026');
    expect(statementDateField({ ...draft, finalizedOn: isoDate('2026-01-20') }, today)).toBe(
      '20.01.2026',
    );
    expect(
      statementDateField(
        { ...draft, statementDate: isoDate('2026-01-15'), finalizedOn: isoDate('2026-01-20') },
        today,
      ),
    ).toBe('15.01.2026');
  });

  it('parses German dates and rejects anything else', () => {
    expect(parseStatementDate(' 15.02.2026 ')).toEqual({ ok: true, date: '2026-02-15' });
    for (const bad of ['', '2026-02-15', '31.02.2026', 'morgen']) {
      expect(parseStatementDate(bad).ok).toBe(false);
    }
  });

  it('round-trips every formatted date (property)', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 2000, max: 2100 }),
        fc.integer({ min: 1, max: 12 }),
        fc.integer({ min: 1, max: 28 }),
        (y, m, d) => {
          const date = makeDate(y, m, d);
          expect(parseStatementDate(formatGermanDate(date))).toEqual({ ok: true, date });
        },
      ),
    );
  });

  it('explains every reason', () => {
    for (const reason of ['noSender', 'noStatementDate', 'unknownCostItem'] as const) {
      expect(documentProblem(reason).length).toBeGreaterThan(10);
    }
  });

  it('detects letter changes field by field (T-54.22)', () => {
    const letter = { intro: 'A', closing: 'B', householdServices: true };
    const stored = { ...draft, statementDate: isoDate('2026-02-01'), letter };
    expect(letterChanged(stored, isoDate('2026-02-01'), { ...letter })).toBe(false);
    expect(letterChanged(stored, isoDate('2026-02-01'), { ...letter, objectionNote: false })).toBe(
      false,
    );
    expect(letterChanged(stored, isoDate('2026-02-02'), letter)).toBe(true);
    expect(letterChanged(stored, isoDate('2026-02-01'), { ...letter, intro: 'X' })).toBe(true);
    expect(letterChanged(stored, isoDate('2026-02-01'), { ...letter, objectionNote: true })).toBe(
      true,
    );
    expect(letterChanged(draft, isoDate('2026-02-01'), letter)).toBe(true);
  });

  it('warns about a letter date in the period or after the deadline with a Nachzahlung (T-54.8)', () => {
    const period = { start: isoDate('2025-01-01'), end: isoDate('2025-12-31') };
    const deadline = statementDeadline(period);
    expect(letterDateWarnings(isoDate('2026-02-01'), period, true)).toEqual([]);
    expect(letterDateWarnings(isoDate('2025-12-31'), period, false).map((w) => w.rules)).toEqual([
      ['LR-02'],
    ]);
    const late = addDays(deadline, 1);
    expect(letterDateWarnings(late, period, false)).toEqual([]);
    expect(letterDateWarnings(late, period, true).map((w) => w.rules)).toEqual([
      ['LR-03', 'LR-14'],
    ]);
    expect(letterDateWarnings(deadline, period, true)).toEqual([]);
  });

  it('never warns for dates between period end and deadline (property)', () => {
    const period = { start: isoDate('2025-01-01'), end: isoDate('2025-12-31') };
    const deadline = statementDeadline(period);
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 365 }), fc.boolean(), (offset, nachzahlung) => {
        const date = addDays(period.end, offset);
        if (date > deadline) return;
        expect(letterDateWarnings(date, period, nachzahlung)).toEqual([]);
      }),
    );
  });

  it('lists only the rules behind what is printed (T-54.23)', () => {
    const letter = { intro: '', closing: '', householdServices: true };
    expect(printedRules(['LR-04', 'LR-09', 'LR-13'], letter)).toEqual(['LR-04', 'LR-09']);
    expect(printedRules(['LR-04', 'LR-09'], { ...letter, householdServices: false })).toEqual([
      'LR-04',
    ]);
    expect(printedRules(['LR-04'], { ...letter, objectionNote: true })).toEqual(['LR-04', 'LR-13']);
    expect(printedRules(['LR-04', 'LR-13'], { ...letter, objectionNote: true })).toEqual([
      'LR-04',
      'LR-13',
    ]);
  });

  it('optional due date and payment fields (T-54.9)', () => {
    expect(parseOptionalDueDate('  ')).toEqual({ ok: true, date: undefined });
    expect(parseOptionalDueDate('31.03.2026')).toEqual({ ok: true, date: '2026-03-31' });
    expect(parseOptionalDueDate('März').ok).toBe(false);
    const letter = { intro: 'A', closing: 'B', householdServices: true };
    const stored = { ...draft, statementDate: isoDate('2026-02-01'), letter };
    expect(letterChanged(stored, isoDate('2026-02-01'), { ...letter, bankDetails: '' })).toBe(
      false,
    );
    expect(letterChanged(stored, isoDate('2026-02-01'), { ...letter, bankDetails: 'IBAN' })).toBe(
      true,
    );
    expect(
      letterChanged(stored, isoDate('2026-02-01'), { ...letter, dueDate: isoDate('2026-03-01') }),
    ).toBe(true);
    expect(letterChanged(stored, isoDate('2026-02-01'), { ...letter, creditText: 'x' })).toBe(true);
  });
});
