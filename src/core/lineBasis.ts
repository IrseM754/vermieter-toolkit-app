/**
 * Readable distribution basis per statement line (T-22.12, LR-04 b/c): which key was used, the
 * tenancy's quantity and days, the building total, and how the share follows from them. Used by the
 * PDF and the "Rechenweg" view. Pure formatting, German text, no rounding of money (the share comes
 * from the statement and is only displayed).
 */
import type { CostItem } from './domain';
import { formatEuro } from './money';
import type { StatementLine } from './statement';

export interface LineBasis {
  /** Short German name of the key, e.g. "Wohnfläche". */
  readonly keyLabel: string;
  /** The tenancy's part of the basis, e.g. "60,00 m² × 365 Tage = 21.900,00 m²-Tage". */
  readonly tenancyPart: string;
  /** The building total of the basis, e.g. "36.500,00 m²-Tage"; empty when there is none. */
  readonly total: string;
  /** How the share follows, e.g. "1.000,00 € × 21.900,00 / 36.500,00 = 600,00 €". */
  readonly calculation: string;
}

/** German number with thousands dots; `scale` decimal places are taken from the integer. */
export function formatScaled(value: bigint, scale = 0): string {
  const negative = value < 0n;
  const digits = (negative ? -value : value).toString().padStart(scale + 1, '0');
  const intPart = digits.slice(0, digits.length - scale);
  const fraction = scale > 0 ? `,${digits.slice(digits.length - scale)}` : '';
  let grouped = '';
  for (let i = 0; i < intPart.length; i++) {
    if (i > 0 && (intPart.length - i) % 3 === 0) grouped += '.';
    grouped += intPart[i];
  }
  return `${negative ? '-' : ''}${grouped}${fraction}`;
}

const days = (n: number) => `${String(n)} ${n === 1 ? 'Tag' : 'Tage'}`;

interface KeyUnits {
  readonly scale: number;
  readonly quantity: (q: bigint) => string;
  readonly product: string;
}

/** Per weighted key: how to print one quantity and the name of "quantity × days". */
function unitsFor(type: CostItem['key']['type']): KeyUnits | undefined {
  switch (type) {
    case 'area':
      return { scale: 2, quantity: (q) => `${formatScaled(q, 2)} m²`, product: 'm²-Tage' };
    case 'persons':
      return {
        scale: 0,
        quantity: (q) => `${formatScaled(q)} ${q === 1n ? 'Person' : 'Personen'}`,
        product: 'Personentage',
      };
    case 'units':
      return { scale: 0, quantity: () => '1 Einheit', product: 'Einheitentage' };
    case 'mea':
      return { scale: 0, quantity: (q) => `${formatScaled(q)} MEA`, product: 'MEA-Tage' };
    case 'consumption':
      return {
        scale: 0,
        quantity: (q) => `Verbrauch ${formatScaled(q)}`,
        product: 'Verbrauchstage',
      };
    case 'customRatio':
      return { scale: 0, quantity: (q) => `${formatScaled(q)} Anteile`, product: 'Anteilstage' };
    case 'direct':
      return { scale: 0, quantity: () => 'direkt zugeordnet', product: 'Tage' };
    default:
      return undefined;
  }
}

/** German name of each key type (Rechenweg, cost item list). */
export const KEY_LABELS: Record<CostItem['key']['type'], string> = {
  area: 'Wohnfläche',
  persons: 'Personen',
  units: 'Wohneinheiten',
  mea: 'Miteigentumsanteile',
  consumption: 'Verbrauch',
  direct: 'Direkte Zuordnung',
  customRatio: 'Vereinbarter Schlüssel',
  heatingSplit: 'Verbrauch und Wohnfläche',
  consumptionByParty: 'Zählerwert je Mieter',
  fixedAmounts: 'Einzelbetrag laut Abrechnung',
};

/** Building totals named in the plain form (T-54.4). */
const PLAIN_TOTAL: Partial<Record<CostItem['key']['type'], (total: bigint) => string>> = {
  area: (t) => `${formatScaled(t, 2)} m² Gesamtfläche`,
  units: (t) => `${formatScaled(t)} ${t === 1n ? 'Einheit' : 'Einheiten'}`,
  mea: (t) => `${formatScaled(t)} MEA`,
};

/**
 * `periodDays` (days of the billing period) enables the plain form "60,00 m² von 100,00 m²
 * Gesamtfläche" for area, units and MEA when the tenancy covers the whole period (T-54.4, review
 * M4). These keys count every unit for every day (vacancy stays with the landlord), so the total
 * quantity is the total weight divided by the period days.
 */
export function describeLineBasis(
  line: StatementLine,
  item: CostItem,
  periodDays?: number,
): LineBasis {
  const splitPercent =
    item.key.type === 'heatingSplit' || item.key.type === 'consumptionByParty'
      ? item.key.consumptionPercent
      : undefined;
  const keyLabel =
    splitPercent === undefined
      ? KEY_LABELS[item.key.type]
      : `${String(splitPercent)} % ${item.key.type === 'heatingSplit' ? 'Verbrauch' : 'nach Zählerwert je Mieter'}, ${String(100 - splitPercent)} % Wohnfläche`;
  const share = formatEuro(line.share);
  const units = unitsFor(item.key.type);

  if (item.key.type === 'direct') {
    // T-54.24: no "365 Tage = 365 Tage von 365 Tage"; days only when the unit changed hands.
    if (line.tenancyWeight === line.totalWeight) {
      return {
        keyLabel,
        tenancyPart: 'Direkt Ihrer Wohnung zugeordnet',
        total: '',
        calculation: `${formatEuro(line.itemTotal)} = ${share}`,
      };
    }
    const own = formatScaled(line.tenancyWeight);
    const total = formatScaled(line.totalWeight);
    return {
      keyLabel,
      tenancyPart: `Direkt Ihrer Wohnung zugeordnet, anteilig nach Tagen: ${days(Number(line.tenancyWeight))}`,
      total: `${total} Tage`,
      calculation: `${formatEuro(line.itemTotal)} × ${own} / ${total} = ${share}`,
    };
  }
  if (units) {
    // Adjacent segments with the same quantity (e.g. split only by a person-count change while the
    // key is area) are shown as one part.
    const merged: { quantity: bigint; days: number }[] = [];
    for (const c of line.components) {
      const last = merged.at(-1);
      if (last?.quantity === c.quantity) last.days += c.segment.days;
      else merged.push({ quantity: c.quantity, days: c.segment.days });
    }
    const plainTotal = PLAIN_TOTAL[item.key.type];
    const only = merged.length === 1 ? merged[0] : undefined;
    if (
      plainTotal &&
      only &&
      periodDays !== undefined &&
      periodDays > 0 &&
      only.days === periodDays &&
      line.totalWeight % BigInt(periodDays) === 0n
    ) {
      const totalQuantity = line.totalWeight / BigInt(periodDays);
      return {
        keyLabel,
        tenancyPart: units.quantity(only.quantity),
        total: plainTotal(totalQuantity),
        calculation: `${formatEuro(line.itemTotal)} × ${formatScaled(only.quantity, units.scale)} / ${formatScaled(totalQuantity, units.scale)} = ${share}`,
      };
    }
    const parts = merged.map((m) =>
      item.key.type === 'direct' ? days(m.days) : `${units.quantity(m.quantity)} × ${days(m.days)}`,
    );
    const ownWeight = formatScaled(line.tenancyWeight, units.scale);
    const totalWeight = formatScaled(line.totalWeight, units.scale);
    return {
      keyLabel,
      tenancyPart: `${parts.join(' + ')} = ${ownWeight} ${units.product}`,
      total: `${totalWeight} ${units.product}`,
      calculation: `${formatEuro(line.itemTotal)} × ${ownWeight} / ${totalWeight} = ${share}`,
    };
  }
  if (item.key.type === 'consumptionByParty' && splitPercent === undefined) {
    const own = formatScaled(line.tenancyWeight);
    const total = formatScaled(line.totalWeight);
    return {
      keyLabel,
      tenancyPart: `Zählerwert ${own}`,
      total: `Zählerwerte gesamt ${total}`,
      calculation: `${formatEuro(line.itemTotal)} × ${own} / ${total} = ${share}`,
    };
  }
  if (splitPercent !== undefined) {
    // LR-07 manual split (T-54.2, T-44b): one calculation per part, then their sum.
    const parts = line.parts ?? [];
    const described = parts.map((p) => {
      const partUnits = p.basis === 'reading' ? undefined : unitsFor(p.basis);
      const scale = partUnits?.scale ?? 0;
      const product = partUnits?.product ?? (p.basis === 'reading' ? 'Zählerwerten' : '');
      const name = p.basis === 'area' ? 'Flächenanteil' : 'Verbrauchsanteil';
      return {
        basis: `${name}: ${formatScaled(p.weight, scale)} von ${formatScaled(p.totalWeight, scale)} ${product}`,
        calculation: `${name} ${formatEuro(p.partTotal)} × ${formatScaled(p.weight, scale)} / ${formatScaled(p.totalWeight, scale)} = ${formatEuro(p.amount)}`,
      };
    });
    return {
      keyLabel,
      tenancyPart:
        described.length > 0
          ? described.map((d) => d.basis).join('; ')
          : 'Anteil nach Verbrauch und nach Wohnfläche, jeweils nach Tagen',
      total: '',
      calculation:
        described.length > 0
          ? `${described.map((d) => d.calculation).join(' + ')}; zusammen ${share}`
          : `Gesamtkosten ${formatEuro(line.itemTotal)}, Ihr Anteil ${share}`,
    };
  }
  return {
    keyLabel,
    tenancyPart: 'Betrag laut Abrechnung des Dienstleisters',
    total: '',
    calculation: `Ihr Anteil ${share} von ${formatEuro(line.itemTotal)}`,
  };
}
