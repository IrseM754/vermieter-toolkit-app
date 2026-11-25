import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  addCents,
  cents,
  formatEuro,
  MoneyError,
  negateCents,
  parseEuro,
  subtractCents,
  sumCents,
} from './money';

describe('cents', () => {
  it('accepts safe integers', () => {
    expect(cents(0)).toBe(0);
    expect(cents(-150)).toBe(-150);
  });

  it('normalises -0 to 0', () => {
    expect(Object.is(cents(-0), 0)).toBe(true);
  });

  it.each([1.5, NaN, Infinity, -Infinity, Number.MAX_SAFE_INTEGER + 1])('rejects %s', (v) => {
    expect(() => cents(v)).toThrow(MoneyError);
  });
});

describe('arithmetic', () => {
  it('adds, subtracts, negates and sums', () => {
    expect(addCents(cents(150), cents(-50))).toBe(100);
    expect(subtractCents(cents(150), cents(200))).toBe(-50);
    expect(negateCents(cents(7))).toBe(-7);
    expect(sumCents([cents(1), cents(2), cents(3)])).toBe(6);
    expect(sumCents([])).toBe(0);
  });

  it('throws when a sum leaves the safe integer range', () => {
    const big = cents(Number.MAX_SAFE_INTEGER);
    expect(() => sumCents([big, cents(1)])).toThrow(MoneyError);
  });
});

describe('formatEuro', () => {
  it.each([
    [0, '0,00 €'],
    [5, '0,05 €'],
    [-5, '-0,05 €'],
    [100, '1,00 €'],
    [99999, '999,99 €'],
    [100000, '1.000,00 €'],
    [123456, '1.234,56 €'],
    [-123456789, '-1.234.567,89 €'],
  ])('formats %d as %s', (input, expected) => {
    expect(formatEuro(cents(input))).toBe(expected);
  });

  it('can omit the symbol', () => {
    expect(formatEuro(cents(123456), { withSymbol: false })).toBe('1.234,56');
  });
});

describe('parseEuro', () => {
  it.each([
    ['1.234,56', 123456],
    ['1234,56', 123456],
    ['1234', 123400],
    ['12,5', 1250],
    ['0,05', 5],
    ['-3,00', -300],
    ['+3', 300],
    ['1.234,56 €', 123456],
    ['1.234,56€', 123456],
    ['€ 12', 1200],
    ['12 EUR', 1200],
    [' 7 ', 700],
    ['1 234,00'.replace(' ', ''), 123400],
    ['1.000.000', 100000000],
  ])('parses %j as %d', (input, expected) => {
    expect(parseEuro(input)).toEqual({ ok: true, value: expected });
  });

  it.each([
    '',
    '   ',
    'abc',
    '1,234.56',
    '12.34',
    '1.23,4',
    '12,345',
    '1..234',
    ',50',
    '1.2345',
    '--1',
  ])('rejects %j', (input) => {
    expect(parseEuro(input).ok).toBe(false);
  });

  it('rejects amounts beyond the safe range', () => {
    expect(parseEuro('99999999999999999999').ok).toBe(false);
  });
});

describe('properties', () => {
  const safeCents = fc.integer({ min: -1e13, max: 1e13 });

  it('parse(format(x)) === x', () => {
    fc.assert(
      fc.property(safeCents, (n) => {
        expect(parseEuro(formatEuro(cents(n)))).toEqual({ ok: true, value: cents(n) });
      }),
    );
  });

  it('format without symbol round-trips too', () => {
    fc.assert(
      fc.property(safeCents, (n) => {
        expect(parseEuro(formatEuro(cents(n), { withSymbol: false }))).toEqual({
          ok: true,
          value: cents(n),
        });
      }),
    );
  });

  it('sum is order independent', () => {
    fc.assert(
      fc.property(fc.array(safeCents, { maxLength: 50 }), (xs) => {
        const values = xs.map(cents);
        expect(sumCents(values)).toBe(sumCents([...values].reverse()));
      }),
    );
  });
});

describe('parseEuro whitespace variants', () => {
  it('accepts no-break spaces before the euro sign', () => {
    expect(parseEuro(`1.234,56${String.fromCharCode(0xa0)}€`)).toEqual({ ok: true, value: 123456 });
    expect(parseEuro(`5,00${String.fromCharCode(0x202f)}€`)).toEqual({ ok: true, value: 500 });
  });
});

describe('parseEuro regression', () => {
  it('does not treat the letter s as whitespace', () => {
    expect(parseEuro('1s2').ok).toBe(false);
  });
});
