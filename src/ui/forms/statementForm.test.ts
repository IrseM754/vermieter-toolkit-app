import { describe, expect, it } from 'vitest';
import { isoDate } from '../../core/dates';
import { statementDraftSchema } from '../../storage/schema';
import {
  formToNewStatement,
  localToday,
  newStatementDefaults,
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
});
