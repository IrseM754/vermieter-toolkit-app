import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { parseWholeNumber } from './wholeNumber';

describe('parseWholeNumber (T-49.6)', () => {
  it('accepts plain digits and correct thousands groups', () => {
    expect(parseWholeNumber('0')).toBe(0);
    expect(parseWholeNumber(' 12500 ')).toBe(12500);
    expect(parseWholeNumber('1.234')).toBe(1234);
    expect(parseWholeNumber('12.500.000')).toBe(12_500_000);
  });

  it('rejects decimals and anything ambiguous instead of misreading it', () => {
    for (const bad of [
      '12.5',
      '1.23',
      '12,5',
      '-3',
      '1.2345',
      '.500',
      '1..000',
      '',
      'abc',
      '1 000',
    ]) {
      expect(parseWholeNumber(bad)).toBeUndefined();
    }
  });

  it('round-trips German grouping of any number (property)', () => {
    fc.assert(
      fc.property(fc.nat(999_999_999_999), (n) => {
        const grouped = n.toLocaleString('de-DE', { useGrouping: true });
        expect(parseWholeNumber(String(n))).toBe(n);
        expect(parseWholeNumber(grouped)).toBe(n);
      }),
    );
  });
});
