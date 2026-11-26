/**
 * Renderer-independent content of one tenant's statement letter (T-50a). Pure: everything is
 * computed here as plain German strings, the PDF renderer (T-50b) only lays it out.
 *
 * LR-04 (VERIFY): every cost row carries (a) the item's total cost, (b) the distribution key with its
 * explanation, (c) the calculation of the tenant's share; (d) the deducted advances follow the rows.
 * Every document carries the disclaimer from SPEC §6. LR-13 (objection period) is printed only if
 * the user asks for it (`includeObjectionNote`): the rule says "not on PDF unless user wants it".
 */
import { recipientAddressLines, senderAddressLines } from '../core/addresses';
import { daysInclusive, formatGermanDate, type DateInterval, type IsoDate } from '../core/dates';
import type { CostItem, Property } from '../core/domain';
import {
  BETRKV_CATEGORIES,
  NON_ALLOCATABLE_CATEGORIES,
  OBJECTION_PERIOD_MONTHS,
} from '../core/legal/constants';
import { describeLineBasis } from '../core/lineBasis';
import { formatEuro } from '../core/money';
import { advancesLabel, householdServicesTotal, outcomeText } from '../core/resultTexts';
import type { TenancyStatement } from '../core/statement';
import { DISCLAIMER } from '../core/texts';

export interface CostRow {
  label: string;
  category: string;
  /** LR-04 (a) */
  total: string;
  /** LR-04 (b) */
  key: string;
  basis: string;
  /** LR-04 (c) */
  calculation: string;
  share: string;
}

/** Editable parts of the letter (T-51). */
export interface LetterTexts {
  intro: string;
  closing: string;
  householdServices: boolean;
  /** T-54.9: optional payment details for a Nachzahlung; text for a Guthaben. */
  dueDate?: IsoDate | undefined;
  bankDetails?: string | undefined;
  creditText?: string | undefined;
}

export const DEFAULT_CREDIT_TEXT = 'Das Guthaben überweise ich Ihnen auf Ihr Konto.';

/** Outcome-dependent sentence after the result (T-54.9, review M9); undefined when balanced. */
export function paymentParagraph(
  statement: Pick<TenancyStatement, 'outcome' | 'balance'>,
  letter: LetterTexts,
): string | undefined {
  if (statement.outcome === 'nachzahlung') {
    const amount = formatEuro(statement.balance);
    const until = letter.dueDate ? ` bis zum ${formatGermanDate(letter.dueDate)}` : '';
    const bank = letter.bankDetails?.trim();
    return `Bitte überweisen Sie den Betrag von ${amount}${until}${bank ? ` auf folgendes Konto: ${bank}` : ''}.`;
  }
  if (statement.outcome === 'guthaben') {
    const text = letter.creditText?.trim();
    return text === undefined || text === '' ? DEFAULT_CREDIT_TEXT : text;
  }
  return undefined;
}

export const DEFAULT_LETTER: LetterTexts = {
  intro:
    'hiermit erhalten Sie die Abrechnung der Betriebskosten für den oben genannten Zeitraum. Die Aufstellung zeigt für jede Kostenart die Gesamtkosten, den Verteilerschlüssel und die Berechnung Ihres Anteils.',
  closing: 'Mit freundlichen Grüßen',
  householdServices: true,
};

export interface StatementDocument {
  sender: string[];
  recipient: string[];
  date: string;
  subject: string;
  /** "Guten Tag Erika Mustermann und Max Mustermann," */
  salutation: string;
  intro: string;
  propertyLine: string;
  tenancyLine: string;
  rows: CostRow[];
  totalShare: string;
  /** LR-04 (d) */
  advancesLabel: string;
  advances: string;
  result: string;
  /** T-54.9: what happens with the result (payment request or credit). */
  payment?: string;
  /** Lease-excluded shares the landlord bears, as sentences (may be empty). */
  notes: string[];
  /** LR-09: tenant's share of § 35a labour costs per item, if any. */
  householdServices: { label: string; amount: string }[];
  householdServicesTotal: string | undefined;
  /** LR-13, only if the user opted in. */
  objectionNote?: string;
  closing: string;
  /** Landlord's name under the closing. */
  signature: string;
  disclaimer: string;
}

export type BuildDocumentResult =
  | { ok: true; document: StatementDocument }
  | { ok: false; reason: 'noSender' | 'noStatementDate' | 'unknownCostItem' };

const CATEGORY_LABELS: Record<string, string> = Object.fromEntries(
  [...BETRKV_CATEGORIES, ...NON_ALLOCATABLE_CATEGORIES].map((c) => [c.key, c.label]),
);

/**
 * T-54.5: shares come from largest-remainder rounding (CLAUDE.md §4), so a line recomputed by hand
 * can differ by a cent from the printed share. Printed whenever a row has a calculation.
 */
/**
 * T-54.15: provider heating amounts carry no weights, so the labour costs of such an item are split
 * in proportion to each tenant's amount. The provider's per-unit figure may differ.
 */
export const LABOUR_BY_AMOUNT = '(anteilig nach Ihrem Heizkostenbetrag)';

export const ROUNDING_NOTE =
  'Alle Beträge sind auf volle Cent gerundet. Rundungsdifferenzen von einem Cent werden so verteilt, dass die Anteile aller Parteien zusammen genau die Gesamtkosten ergeben.';

export const PROVIDER_ENCLOSED =
  'Die Heizkostenabrechnung des Abrechnungsdienstes für Ihre Wohnung liegt diesem Schreiben bei. Daraus ergibt sich der Betrag, der in der Aufstellung als „Einzelbetrag laut Abrechnung“ steht.';

const range = (r: DateInterval) => `${formatGermanDate(r.start)} – ${formatGermanDate(r.end)}`;

export function buildStatementDocument(input: {
  statement: TenancyStatement;
  property: Property;
  period: DateInterval;
  costItems: readonly CostItem[];
  statementDate: IsoDate | undefined;
  /** LR-13: print the tenant's objection period (default: no). */
  includeObjectionNote?: boolean;
  /** T-51: editable texts; DEFAULT_LETTER when absent. */
  letter?: LetterTexts | undefined;
}): BuildDocumentResult {
  const { statement, property, period, statementDate } = input;
  const sender = senderAddressLines(property);
  if (sender === undefined) return { ok: false, reason: 'noSender' };
  if (statementDate === undefined) return { ok: false, reason: 'noStatementDate' };

  const items = new Map(input.costItems.map((c) => [c.id, c]));
  const periodDays = daysInclusive(period);
  const rows: CostRow[] = [];
  for (const line of statement.lines) {
    const item = items.get(line.costItemId);
    if (item === undefined) return { ok: false, reason: 'unknownCostItem' };
    const basis = describeLineBasis(line, item, periodDays);
    rows.push({
      label: line.label,
      category: CATEGORY_LABELS[line.category] ?? line.category,
      total: formatEuro(line.itemTotal),
      key: basis.keyLabel,
      basis: basis.total === '' ? basis.tenancyPart : `${basis.tenancyPart} von ${basis.total}`,
      calculation: basis.calculation,
      share: formatEuro(line.share),
    });
  }

  const unit = property.units.find((u) => u.id === statement.tenancy.unitId);
  const letter = input.letter ?? DEFAULT_LETTER;
  const labour = letter.householdServices ? householdServicesTotal(statement) : undefined;
  const names = statement.tenancy.tenantNames;
  const salutation = `Guten Tag ${
    names.length <= 1
      ? (names[0] ?? '')
      : `${names.slice(0, -1).join(', ')} und ${names[names.length - 1] ?? ''}`
  },`;
  return {
    ok: true,
    document: {
      sender,
      recipient: recipientAddressLines(statement.tenancy, property),
      date: formatGermanDate(statementDate),
      subject: `Betriebskostenabrechnung für den Zeitraum ${range(period)}`,
      salutation,
      intro: letter.intro.trim(),
      propertyLine: `Mietobjekt: ${property.street}, ${property.zip} ${property.city}${unit ? `, ${unit.label}` : ''}`,
      tenancyLine: `Abrechnungszeitraum: ${range(period)}; davon Ihre Mietzeit: ${range(statement.range)} (${String(statement.daysInPeriod)} Tage)`,
      rows,
      totalShare: formatEuro(statement.totalShare),
      advancesLabel: advancesLabel(statement),
      advances: formatEuro(statement.advances.credited),
      result: outcomeText(statement),
      ...(() => {
        const payment = paymentParagraph(statement, letter);
        return payment === undefined ? {} : { payment };
      })(),
      notes: [
        ...statement.excludedByLease.map(
          (e) =>
            `${e.label}: Ihr Anteil von ${formatEuro(e.share)} wird nicht berechnet, weil der Mietvertrag diese Kosten nicht vorsieht.`,
        ),
        // LR-04 (b, c): a provider amount is only traceable with the provider's statement (T-54.6).
        ...(statement.lines.some((l) => l.keyType === 'fixedAmounts') ? [PROVIDER_ENCLOSED] : []),
        ...(statement.lines.some((l) => l.keyType !== 'fixedAmounts') ? [ROUNDING_NOTE] : []),
      ],
      householdServices: (letter.householdServices ? statement.householdServices : []).map((h) => ({
        label: h.splitByAmount ? `${h.label} ${LABOUR_BY_AMOUNT}` : h.label,
        amount: formatEuro(h.amount),
      })),
      householdServicesTotal: labour === undefined ? undefined : formatEuro(labour),
      ...(input.includeObjectionNote === true
        ? {
            objectionNote: `Einwendungen gegen diese Abrechnung können Sie bis zum Ablauf des ${String(OBJECTION_PERIOD_MONTHS)}. Monats nach Zugang der Abrechnung mitteilen (§ 556 Abs. 3 BGB).`,
          }
        : {}),
      closing: letter.closing.trim(),
      signature: sender[0] ?? '',
      disclaimer: DISCLAIMER,
    },
  };
}
