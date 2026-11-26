/**
 * "Vorauszahlungen & Zahlungen" step (T-44c): optional advances actually received per tenancy.
 * Empty field = the scheduled amount ("Soll") is deducted (LR-15, VERIFY).
 */
import { formatEuro, parseEuro, type Cents } from '../../core/money';
import type { FormErrors } from './propertyForm';

/** tenancyId → typed amount ('' = not entered). */
export type AdvancesFormValues = Record<string, string>;

export type AdvancesFormResult =
  | { ok: true; advancesReceived: Record<string, Cents> | undefined }
  | { ok: false; errors: FormErrors };

export function advancesToForm(
  received: Readonly<Record<string, Cents>> | undefined,
  tenancyIds: readonly string[],
): AdvancesFormValues {
  return Object.fromEntries(
    tenancyIds.map((id) => {
      const value = received?.[id];
      return [id, value === undefined ? '' : formatEuro(value, { withSymbol: false })];
    }),
  );
}

/**
 * Entered amounts for the listed tenancies. Overrides stored for tenancies that are no longer in
 * the period are dropped: they could never be used and would only confuse a later edit.
 */
export function formToAdvancesReceived(
  values: AdvancesFormValues,
  tenancyIds: readonly string[],
): AdvancesFormResult {
  const errors: FormErrors = {};
  const result: Record<string, Cents> = {};
  for (const id of tenancyIds) {
    const raw = (values[id] ?? '').trim();
    if (raw === '') continue;
    const parsed = parseEuro(raw);
    if (!parsed.ok || parsed.value < 0) {
      errors[id] = 'Bitte einen Betrag ab 0 angeben, z. B. 1.800,00, oder das Feld leer lassen.';
    } else {
      result[id] = parsed.value;
    }
  }
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, advancesReceived: Object.keys(result).length > 0 ? result : undefined };
}

/**
 * Plausibility hint for an entered "received" amount (T-49.5, review M2). Not an error: the tenant
 * may really have paid much less. The thresholds are a typing-mistake heuristic, not legal values.
 */
export function receivedAmountHint(
  received: Cents,
  scheduled: Cents,
  monthlyAmounts: readonly Cents[],
): string | undefined {
  if (scheduled <= 0) return undefined;
  if (received !== scheduled && monthlyAmounts.includes(received)) {
    return `Das ist der Betrag für einen Monat. Bitte die Summe aller Zahlungen im Zeitraum eintragen (laut Vertrag ${formatEuro(scheduled)}).`;
  }
  if (2 * received < scheduled || 2 * received > 3 * scheduled) {
    return `Weicht stark vom vereinbarten Betrag ab (${formatEuro(scheduled)}). Bitte prüfen, ob die Summe für den ganzen Zeitraum eingetragen ist.`;
  }
  return undefined;
}
