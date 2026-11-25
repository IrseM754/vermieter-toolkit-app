/**
 * Money in integer euro cents (CLAUDE.md §4). Never use floating point for money.
 */

declare const centsBrand: unique symbol;
export type Cents = number & { readonly [centsBrand]: 'Cents' };

export class MoneyError extends Error {
  override name = 'MoneyError';
}

/** Wrap a safe integer as Cents. Throws on non-integers, NaN, Infinity or unsafe magnitudes. */
export function cents(value: number): Cents {
  if (!Number.isSafeInteger(value)) {
    throw new MoneyError(`Not a safe integer cent amount: ${String(value)}`);
  }
  // Normalise -0 to 0 so formatting and equality behave.
  return (value === 0 ? 0 : value) as Cents;
}

export const ZERO_CENTS: Cents = cents(0);

export function addCents(a: Cents, b: Cents): Cents {
  return cents(a + b);
}

export function subtractCents(a: Cents, b: Cents): Cents {
  return cents(a - b);
}

export function negateCents(a: Cents): Cents {
  return cents(-a);
}

export function sumCents(values: readonly Cents[]): Cents {
  let total = 0;
  for (const value of values) {
    total += value;
    if (!Number.isSafeInteger(total)) throw new MoneyError('Sum exceeds safe integer range');
  }
  return cents(total);
}

/** Group an unsigned digit string with "." every three digits from the right. */
function groupThousands(digits: string): string {
  let out = '';
  for (let i = 0; i < digits.length; i++) {
    const remaining = digits.length - i;
    if (i > 0 && remaining % 3 === 0) out += '.';
    out += digits[i];
  }
  return out;
}

export interface FormatOptions {
  /** Append " €" (default true). */
  withSymbol?: boolean;
}

/**
 * German format: 123456 → "1.234,56 €", -5 → "-0,05 €".
 * Deterministic (does not depend on the runtime's Intl data).
 */
export function formatEuro(amount: Cents, options: FormatOptions = {}): string {
  const withSymbol = options.withSymbol ?? true;
  const negative = amount < 0;
  const abs = Math.abs(amount);
  const euros = Math.floor(abs / 100);
  const rest = abs % 100;
  const text = `${negative ? '-' : ''}${groupThousands(String(euros))},${String(rest).padStart(2, '0')}`;
  return withSymbol ? `${text} €` : text;
}

export type ParseResult = { ok: true; value: Cents } | { ok: false; error: string };

// Optional sign, euros either plain digits or grouped with ".", optional ",d" or ",dd" fraction.
const GERMAN_AMOUNT = /^([+-])?(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?$/;

/**
 * Parse a German-formatted euro amount as typed by a user.
 * Accepts: "1.234,56", "1234,56", "1234", "12,5", "-3,00", "1.234,56 €", "€ 12", " 7 ".
 * Rejects ambiguous or foreign formats such as "1,234.56", "12.34", "1.23,4", "12,345".
 */
export function parseEuro(input: string): ParseResult {
  const cleaned = input
    .replace(/\s/g, ' ') // \s also covers no-break spaces (U+00A0, U+202F)
    .trim()
    .replace(/^€\s*/, '')
    .replace(/\s*(€|EUR)$/i, '')
    .trim();
  if (cleaned === '') return { ok: false, error: 'Leere Eingabe' };

  const match = GERMAN_AMOUNT.exec(cleaned);
  if (!match) return { ok: false, error: `Kein gültiger Betrag: "${input}"` };

  const [, sign, euroPart = '', fraction = ''] = match;
  const euros = euroPart.replace(/\./g, '');
  const centDigits = fraction.padEnd(2, '0');
  const magnitude = Number(euros) * 100 + Number(centDigits);
  if (!Number.isSafeInteger(magnitude)) return { ok: false, error: 'Betrag zu groß' };

  return { ok: true, value: cents(sign === '-' ? -magnitude : magnitude) };
}
