/**
 * German wording for a tenancy result, shared by the Ergebnis screen (T-46) and the PDF (T-50).
 */
import { formatEuro, negateCents, sumCents } from './money';
import type { TenancyStatement } from './statement';

/** "Nachzahlung 123,45 €" / "Guthaben 12,00 €" / "Ausgeglichen (0,00 €)". */
export function outcomeText(statement: Pick<TenancyStatement, 'outcome' | 'balance'>): string {
  switch (statement.outcome) {
    case 'nachzahlung':
      return `Nachzahlung ${formatEuro(statement.balance)}`;
    case 'guthaben':
      return `Guthaben ${formatEuro(negateCents(statement.balance))}`;
    case 'ausgeglichen':
      return 'Ausgeglichen (0,00 €)';
  }
}

export function advancesLabel(statement: Pick<TenancyStatement, 'advances'>): string {
  return statement.advances.source === 'override'
    ? 'Abzüglich erhaltene Vorauszahlungen'
    : 'Abzüglich Vorauszahlungen laut Vertrag';
}

/** Tenant's share of § 35a labour costs over all items (LR-09), or undefined if none. */
export function householdServicesTotal(
  statement: Pick<TenancyStatement, 'householdServices'>,
): ReturnType<typeof sumCents> | undefined {
  if (statement.householdServices.length === 0) return undefined;
  return sumCents(statement.householdServices.map((h) => h.amount));
}
