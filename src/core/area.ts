/**
 * Living area (Wohnfläche) as typed by a user, stored exactly as an integer in 1/100 m² (T-41).
 * Strict like parseEuro: "60", "60,5", "60,25", "1.060,25", "60,5 m²" are accepted;
 * "60.5", "60,255", "abc", "" and negative values are rejected.
 */
export type AreaParseResult = { ok: true; value: number } | { ok: false; error: string };

const GERMAN_AREA = /^(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?$/;

/** Upper bound far above any flat or house; guards against typos like 600000. */
export const MAX_AREA_CENTI_M2 = 10_000_000; // 100.000 m²

export function parseAreaM2(input: string): AreaParseResult {
  const cleaned = input
    .replace(/\s/g, ' ')
    .replace(/m²|m2|qm/gi, '')
    .trim();
  const match = GERMAN_AREA.exec(cleaned);
  if (!match) {
    return { ok: false, error: 'Bitte die Fläche in m² angeben, z. B. 60 oder 60,5.' };
  }
  const whole = Number((match[1] ?? '0').replace(/\./g, ''));
  const fraction = Number((match[2] ?? '').padEnd(2, '0'));
  const value = whole * 100 + fraction;
  if (value <= 0) return { ok: false, error: 'Die Fläche muss größer als 0 m² sein.' };
  if (value > MAX_AREA_CENTI_M2) {
    return { ok: false, error: 'Diese Fläche ist unrealistisch groß. Bitte prüfen.' };
  }
  return { ok: true, value };
}

/** 6050 → "60,50 m²" (always two decimals, thousands dots). */
export function formatAreaM2(centiM2: number, withUnit = true): string {
  const whole = Math.floor(centiM2 / 100);
  const fraction = String(centiM2 % 100).padStart(2, '0');
  const grouped = String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${grouped},${fraction}${withUnit ? ' m²' : ''}`;
}
