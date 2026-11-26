/**
 * Strict German whole-number input (T-49.6, review M3): "12500" or "12.500" (dots only as
 * thousands separators). "12.5", "1.23", "12,5" or "-3" are rejected instead of being read as
 * something else: a silently misread meter value would shift money between tenants.
 */
const PLAIN = /^\d{1,15}$/;
const GROUPED = /^\d{1,3}(\.\d{3}){1,4}$/;

export function parseWholeNumber(input: string): number | undefined {
  const text = input.trim();
  if (PLAIN.test(text)) return Number(text);
  if (GROUPED.test(text)) return Number(text.replace(/\./g, ''));
  return undefined;
}
