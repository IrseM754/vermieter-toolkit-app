import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  addDays,
  addMonthsClamped,
  compareDates,
  containsDate,
  DateError,
  daysInclusive,
  daysInMonth,
  endOfMonth,
  formatGermanDate,
  fromDayNumber,
  interval,
  isIsoDate,
  isLeapYear,
  isLongerThanMonths,
  isoDate,
  lastDayOfMonthPeriod,
  makeDate,
  maxDate,
  minDate,
  overlap,
  overlapDays,
  parseGermanDate,
  toDayNumber,
  yearsTouched,
  type DateInterval,
} from './dates';

const d = isoDate;
const iv = (a: string, b: string): DateInterval => interval(d(a), d(b));

/** Independent oracle: JavaScript's UTC calendar (allowed in tests only). */
function oracleDayNumber(value: string): number {
  const [y, m, day] = value.split('-').map(Number) as [number, number, number];
  const ms = Date.UTC(y, m - 1, day);
  return ms / 86_400_000;
}

const arbDayNumber = fc.integer({ min: -100_000, max: 100_000 }); // ~1696..2243
const arbDate = arbDayNumber.map(fromDayNumber);
const arbInterval = fc
  .tuple(arbDayNumber, fc.integer({ min: 0, max: 2000 }))
  .map(([s, len]) => interval(fromDayNumber(s), fromDayNumber(s + len)));

describe('leap years and month lengths', () => {
  it.each([
    [2024, true],
    [2025, false],
    [1900, false],
    [2000, true],
    [2100, false],
  ])('isLeapYear(%d) = %s', (y, expected) => {
    expect(isLeapYear(y)).toBe(expected);
  });

  it('knows month lengths', () => {
    expect(daysInMonth(2024, 2)).toBe(29);
    expect(daysInMonth(2025, 2)).toBe(28);
    expect(daysInMonth(2025, 4)).toBe(30);
    expect(daysInMonth(2025, 12)).toBe(31);
    expect(() => daysInMonth(2025, 13)).toThrow(DateError);
  });
});

describe('validation', () => {
  it.each(['2025-01-01', '2024-02-29', '0001-01-01', '9999-12-31'])('accepts %s', (v) => {
    expect(isIsoDate(v)).toBe(true);
  });

  it.each([
    '2025-02-29',
    '2025-13-01',
    '2025-00-10',
    '2025-04-31',
    '25-01-01',
    '2025-1-1',
    '',
    '0000-01-01',
    '2025-01-01T00:00',
  ])('rejects %j', (v) => {
    expect(isIsoDate(v)).toBe(false);
    expect(() => isoDate(v)).toThrow(DateError);
  });

  it('makeDate builds and validates', () => {
    expect(makeDate(2025, 3, 7)).toBe('2025-03-07');
    expect(() => makeDate(2025, 2, 30)).toThrow(DateError);
  });
});

describe('day numbers', () => {
  it('epoch is day 0', () => {
    expect(toDayNumber(d('1970-01-01'))).toBe(0);
    expect(fromDayNumber(0)).toBe('1970-01-01');
  });

  it('matches the JS UTC calendar oracle', () => {
    fc.assert(
      fc.property(arbDate, (date) => {
        expect(toDayNumber(date)).toBe(oracleDayNumber(date));
      }),
    );
  });

  it('round-trips', () => {
    fc.assert(
      fc.property(arbDayNumber, (n) => {
        expect(toDayNumber(fromDayNumber(n))).toBe(n);
      }),
    );
  });

  it('rejects non-integer day numbers', () => {
    expect(() => fromDayNumber(1.5)).toThrow(DateError);
  });
});

describe('addDays / compare / min / max', () => {
  it('crosses month, year and leap boundaries', () => {
    expect(addDays(d('2024-02-28'), 1)).toBe('2024-02-29');
    expect(addDays(d('2025-02-28'), 1)).toBe('2025-03-01');
    expect(addDays(d('2025-12-31'), 1)).toBe('2026-01-01');
    expect(addDays(d('2025-01-01'), -1)).toBe('2024-12-31');
  });

  it('compares', () => {
    expect(compareDates(d('2025-01-01'), d('2025-01-02'))).toBe(-1);
    expect(compareDates(d('2025-01-02'), d('2025-01-01'))).toBe(1);
    expect(compareDates(d('2025-01-01'), d('2025-01-01'))).toBe(0);
    expect(minDate(d('2025-01-01'), d('2024-01-01'))).toBe('2024-01-01');
    expect(maxDate(d('2025-01-01'), d('2024-01-01'))).toBe('2025-01-01');
  });

  it('string order equals day-number order', () => {
    fc.assert(
      fc.property(arbDate, arbDate, (a, b) => {
        expect(Math.sign(compareDates(a, b))).toBe(Math.sign(toDayNumber(a) - toDayNumber(b)));
      }),
    );
  });
});

describe('intervals', () => {
  it('counts days inclusively', () => {
    expect(daysInclusive(iv('2025-01-01', '2025-01-01'))).toBe(1);
    expect(daysInclusive(iv('2025-01-01', '2025-12-31'))).toBe(365);
    expect(daysInclusive(iv('2024-01-01', '2024-12-31'))).toBe(366);
    expect(daysInclusive(iv('2024-02-01', '2024-02-29'))).toBe(29);
    expect(daysInclusive(iv('2025-07-01', '2026-06-30'))).toBe(365);
  });

  it('rejects reversed intervals', () => {
    expect(() => interval(d('2025-02-01'), d('2025-01-31'))).toThrow(DateError);
    expect(() => daysInclusive({ start: d('2025-02-01'), end: d('2025-01-31') })).toThrow(
      DateError,
    );
  });

  it('contains', () => {
    const r = iv('2025-03-01', '2025-03-31');
    expect(containsDate(r, d('2025-03-01'))).toBe(true);
    expect(containsDate(r, d('2025-03-31'))).toBe(true);
    expect(containsDate(r, d('2025-04-01'))).toBe(false);
  });

  it('computes overlaps', () => {
    expect(overlap(iv('2025-01-01', '2025-06-30'), iv('2025-06-01', '2025-12-31'))).toEqual(
      iv('2025-06-01', '2025-06-30'),
    );
    expect(overlap(iv('2025-01-01', '2025-01-31'), iv('2025-01-31', '2025-02-28'))).toEqual(
      iv('2025-01-31', '2025-01-31'),
    );
    expect(overlap(iv('2025-01-01', '2025-01-31'), iv('2025-02-01', '2025-02-28'))).toBeNull();
    expect(overlapDays(iv('2025-01-01', '2025-01-31'), iv('2025-02-01', '2025-02-28'))).toBe(0);
    expect(overlapDays(iv('2024-02-15', '2024-03-15'), iv('2024-02-01', '2024-02-29'))).toBe(15);
  });

  it('overlap is symmetric and contained in both', () => {
    fc.assert(
      fc.property(arbInterval, arbInterval, (a, b) => {
        const ab = overlap(a, b);
        expect(ab).toEqual(overlap(b, a));
        if (ab) {
          expect(containsDate(a, ab.start) && containsDate(a, ab.end)).toBe(true);
          expect(containsDate(b, ab.start) && containsDate(b, ab.end)).toBe(true);
        }
        expect(overlapDays(a, b)).toBeLessThanOrEqual(Math.min(daysInclusive(a), daysInclusive(b)));
      }),
    );
  });

  it('splitting an interval preserves the day count', () => {
    fc.assert(
      fc.property(arbInterval, fc.nat(), (range, k) => {
        const total = daysInclusive(range);
        const cut = k % total; // 0..total-1 days in the first part
        if (cut === 0) return;
        const firstEnd = addDays(range.start, cut - 1);
        const first = interval(range.start, firstEnd);
        const second = interval(addDays(firstEnd, 1), range.end);
        expect(daysInclusive(first) + daysInclusive(second)).toBe(total);
      }),
    );
  });
});

describe('months', () => {
  it('endOfMonth', () => {
    expect(endOfMonth(d('2024-02-10'))).toBe('2024-02-29');
    expect(endOfMonth(d('2025-02-10'))).toBe('2025-02-28');
    expect(endOfMonth(d('2025-12-01'))).toBe('2025-12-31');
  });

  it('addMonthsClamped clamps to month end', () => {
    expect(addMonthsClamped(d('2025-01-31'), 1)).toBe('2025-02-28');
    expect(addMonthsClamped(d('2024-01-31'), 1)).toBe('2024-02-29');
    expect(addMonthsClamped(d('2025-12-31'), 12)).toBe('2026-12-31');
    expect(addMonthsClamped(d('2025-03-15'), -3)).toBe('2024-12-15');
  });

  it.each([
    ['2025-01-01', 12, '2025-12-31'],
    ['2025-07-15', 12, '2026-07-14'],
    ['2024-02-29', 12, '2025-02-28'],
    ['2023-03-01', 12, '2024-02-29'],
    ['2025-01-31', 1, '2025-02-28'],
    ['2025-01-30', 1, '2025-02-28'],
    ['2025-03-31', 1, '2025-04-30'],
    ['2025-01-15', 1, '2025-02-14'],
  ])('lastDayOfMonthPeriod(%s, %d) = %s', (start, months, expected) => {
    expect(lastDayOfMonthPeriod(d(start), months)).toBe(expected);
  });

  it('rejects non-positive month counts', () => {
    expect(() => lastDayOfMonthPeriod(d('2025-01-01'), 0)).toThrow(DateError);
    expect(() => lastDayOfMonthPeriod(d('2025-01-01'), 1.5)).toThrow(DateError);
  });

  it('isLongerThanMonths', () => {
    expect(isLongerThanMonths(iv('2025-01-01', '2025-12-31'), 12)).toBe(false);
    expect(isLongerThanMonths(iv('2025-01-01', '2026-01-01'), 12)).toBe(true);
    expect(isLongerThanMonths(iv('2024-02-29', '2025-02-28'), 12)).toBe(false);
    expect(isLongerThanMonths(iv('2025-07-01', '2026-06-30'), 12)).toBe(false);
    expect(isLongerThanMonths(iv('2025-07-01', '2026-07-01'), 12)).toBe(true);
  });

  it('a 12-month period is 365 or 366 days', () => {
    fc.assert(
      fc.property(arbDate, (start) => {
        const days = daysInclusive(interval(start, lastDayOfMonthPeriod(start, 12)));
        expect([365, 366]).toContain(days);
      }),
    );
  });
});

describe('years and German format', () => {
  it('yearsTouched', () => {
    expect(yearsTouched(iv('2024-07-01', '2025-06-30'))).toEqual([2024, 2025]);
    expect(yearsTouched(iv('2025-01-01', '2025-12-31'))).toEqual([2025]);
  });

  it('formats and parses German dates', () => {
    expect(formatGermanDate(d('2025-03-07'))).toBe('07.03.2025');
    expect(parseGermanDate('07.03.2025')).toBe('2025-03-07');
    expect(parseGermanDate('7.3.2025')).toBe('2025-03-07');
    expect(parseGermanDate(' 29.02.2024 ')).toBe('2024-02-29');
    expect(parseGermanDate('29.02.2025')).toBeNull();
    expect(parseGermanDate('2025-03-07')).toBeNull();
  });

  it('German format round-trips', () => {
    fc.assert(
      fc.property(arbDate, (date) => {
        expect(parseGermanDate(formatGermanDate(date))).toBe(date);
      }),
    );
  });
});
