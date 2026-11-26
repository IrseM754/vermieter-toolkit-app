import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { formatAreaM2, MAX_AREA_CENTI_M2, parseAreaM2 } from './area';

describe('parseAreaM2', () => {
  it.each([
    ['60', 6000],
    ['60,5', 6050],
    ['60,25', 6025],
    ['1.060,25', 106025],
    [' 60,5 m² ', 6050],
    ['72 qm', 7200],
    ['0,01', 1],
  ])('accepts %j → %i', (input, expected) => {
    expect(parseAreaM2(input)).toEqual({ ok: true, value: expected });
  });

  it.each(['', 'abc', '60.5', '60,255', '-5', '0', '0,00', '1,2,3', '1000000'])(
    'rejects %j with a German message',
    (input) => {
      const result = parseAreaM2(input);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toMatch(/Fläche/);
    },
  );
});

describe('formatAreaM2', () => {
  it('formats with two decimals and thousands dots', () => {
    expect(formatAreaM2(6050)).toBe('60,50 m²');
    expect(formatAreaM2(1)).toBe('0,01 m²');
    expect(formatAreaM2(106025)).toBe('1.060,25 m²');
    expect(formatAreaM2(6000, false)).toBe('60,00');
  });

  it('round-trips: parse(format(x)) = x for every valid area', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: MAX_AREA_CENTI_M2 }), (value) => {
        expect(parseAreaM2(formatAreaM2(value))).toEqual({ ok: true, value });
        expect(parseAreaM2(formatAreaM2(value, false))).toEqual({ ok: true, value });
      }),
    );
  });
});
