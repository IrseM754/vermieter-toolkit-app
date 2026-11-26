/**
 * Heating / hot-water form (T-44). Two ways to enter heating costs:
 *  - 'provider': the result of the meter-reading service (ista, Techem, …) as an amount per party
 *    (key fixedAmounts, LR-07/LR-12). The parts must add up to the total.
 *  - 'manual': the user splits the total themself: x % by recorded consumption per unit, the rest by
 *    Wohnfläche (key heatingSplit, LR-07).
 * Pure functions; the page only wires them to inputs.
 */
import { tenancyRangeInPeriod } from '../../core/advances';
import type { DateInterval } from '../../core/dates';
import {
  costItemSchema,
  partyKey,
  type CostItem,
  type PartyRef,
  type Tenancy,
  type Unit,
} from '../../core/domain';
import { formatEuro, parseEuro, subtractCents, sumCents, type Cents } from '../../core/money';
import type { FormErrors } from './propertyForm';
import { parseWholeNumber } from './wholeNumber';

export const HEATING_CATEGORY_KEYS = [
  'heizung',
  'warmwasser',
  'heizung_warmwasser_verbunden',
] as const;
export type HeatingCategory = (typeof HEATING_CATEGORY_KEYS)[number];

export function isHeatingCategory(category: string): category is HeatingCategory {
  return (HEATING_CATEGORY_KEYS as readonly string[]).includes(category);
}

export interface HeatingParty {
  /** partyKey(): "landlord" or "tenancy:<id>". */
  key: string;
  party: PartyRef;
  label: string;
}

export type HeatingMethod = 'provider' | 'manual';

export interface HeatingFormValues {
  id: string;
  category: HeatingCategory;
  label: string;
  amount: string;
  method: HeatingMethod;
  /** provider: partyKey → typed amount. */
  partyAmounts: Record<string, string>;
  /** provider (optional): consumption share used by the provider, in percent. */
  providerSharePercent: string;
  /** manual: consumption share in percent. */
  consumptionPercent: string;
  /** manual: unitId → recorded consumption (whole number). */
  unitValues: Record<string, string>;
  agreedInLease: boolean;
  labour: string;
  note: string;
}

export type HeatingFormResult = { ok: true; item: CostItem } | { ok: false; errors: FormErrors };

/**
 * Parties that can receive a heating amount: tenancies with days in the period (own use excluded,
 * that share is the landlord's), then the landlord for vacancy and own use. `extra` adds parties
 * an existing item refers to that are no longer in the list, so no amount is silently dropped.
 */
export function heatingParties(
  tenancies: readonly Tenancy[],
  units: readonly Unit[],
  period: DateInterval,
  extra: readonly PartyRef[] = [],
): HeatingParty[] {
  const unitLabel = new Map(units.map((u) => [u.id, u.label]));
  const list: HeatingParty[] = tenancies
    .filter((t) => t.ownUse !== true && tenancyRangeInPeriod(t, period) !== null)
    .map((t) => ({
      key: partyKey({ kind: 'tenancy', tenancyId: t.id }),
      party: { kind: 'tenancy', tenancyId: t.id },
      label: `${unitLabel.get(t.unitId) ?? 'Einheit'}: ${t.tenantNames.join(', ')}`,
    }));
  for (const party of extra) {
    const key = partyKey(party);
    if (party.kind === 'tenancy' && !list.some((p) => p.key === key)) {
      list.push({ key, party, label: 'Mietverhältnis nicht im Zeitraum oder gelöscht' });
    }
  }
  list.push({
    key: 'landlord',
    party: { kind: 'landlord' },
    label: 'Vermieter (Leerstand, Eigennutzung)',
  });
  return list;
}

export function emptyHeatingForm(id: string, units: readonly Unit[]): HeatingFormValues {
  return {
    id,
    category: 'heizung_warmwasser_verbunden',
    label: '',
    amount: '',
    method: 'provider',
    partyAmounts: {},
    providerSharePercent: '',
    consumptionPercent: '',
    unitValues: Object.fromEntries(units.map((u) => [u.id, ''])),
    agreedInLease: true,
    labour: '',
    note: '',
  };
}

const amountText = (value: Cents) => formatEuro(value, { withSymbol: false });

/** True if the item can be edited with this form (heating category and a heating key). */
export function isHeatingItem(item: CostItem): boolean {
  return (
    isHeatingCategory(item.category) &&
    (item.key.type === 'fixedAmounts' || item.key.type === 'heatingSplit')
  );
}

/** Parties an existing item refers to (for heatingParties' `extra`). */
export function referencedParties(item: CostItem | undefined): PartyRef[] {
  return item?.key.type === 'fixedAmounts' ? item.key.amounts.map((a) => a.party) : [];
}

export function heatingItemToForm(item: CostItem, units: readonly Unit[]): HeatingFormValues {
  const values = emptyHeatingForm(item.id, units);
  if (isHeatingCategory(item.category)) values.category = item.category;
  values.label = item.label;
  values.amount = amountText(item.amount);
  values.agreedInLease = item.agreedInLease;
  values.labour =
    item.householdServicesLabour === undefined ? '' : amountText(item.householdServicesLabour);
  values.note = item.note ?? '';
  const key = item.key;
  if (key.type === 'fixedAmounts') {
    values.method = 'provider';
    for (const entry of key.amounts) {
      values.partyAmounts[partyKey(entry.party)] = amountText(entry.amount);
    }
    if (item.consumptionSharePercent !== undefined) {
      values.providerSharePercent = String(item.consumptionSharePercent);
    }
  } else if (key.type === 'heatingSplit') {
    values.method = 'manual';
    values.consumptionPercent = String(key.consumptionPercent);
    for (const [unitId, weight] of Object.entries(key.byUnit)) {
      values.unitValues[unitId] = String(weight);
    }
  }
  return values;
}

const PERCENT = /^\d{1,3}$/;

function parsePercent(raw: string): number | undefined {
  const text = raw.replace(/\s*%$/, '').trim();
  if (!PERCENT.test(text)) return undefined;
  const value = Number(text);
  return value <= 100 ? value : undefined;
}

export function formToHeatingItem(
  values: HeatingFormValues,
  units: readonly Unit[],
  parties: readonly HeatingParty[],
): HeatingFormResult {
  const errors: FormErrors = {};
  const label = values.label.trim();
  if (label === '') errors.label = 'Bitte eine Bezeichnung angeben, z. B. „Heizkosten laut ista“.';
  else if (label.length > 200) errors.label = 'Höchstens 200 Zeichen.';
  const amount = parseEuro(values.amount);
  if (!amount.ok) errors.amount = 'Bitte den Gesamtbetrag angeben, z. B. 4.250,00.';

  let labour: Cents | undefined;
  if (values.labour.trim() !== '') {
    const parsed = parseEuro(values.labour);
    if (!parsed.ok || parsed.value < 0) {
      errors.labour = 'Bitte einen Betrag ab 0 angeben, z. B. 250,00, oder das Feld leer lassen.';
    } else {
      labour = parsed.value;
    }
  }
  const note = values.note.trim();
  if (note.length > 2000) errors.note = 'Höchstens 2000 Zeichen.';

  let key: CostItem['key'] | undefined;
  let consumptionSharePercent: number | undefined;
  if (values.method === 'provider') {
    const amounts: { party: PartyRef; amount: Cents }[] = [];
    for (const p of parties) {
      const raw = (values.partyAmounts[p.key] ?? '').trim();
      if (raw === '' && p.party.kind === 'landlord') continue; // no vacancy share
      const parsed = parseEuro(raw);
      if (!parsed.ok) {
        errors[`party.${p.key}`] =
          raw === ''
            ? 'Bitte den Betrag laut Heizkostenabrechnung angeben (0 falls keiner).'
            : 'Kein gültiger Betrag, z. B. 1.234,56.';
      } else {
        amounts.push({ party: p.party, amount: parsed.value });
      }
    }
    if (amounts.length === 0 && Object.keys(errors).every((k) => !k.startsWith('party.'))) {
      errors.parties = 'Bitte mindestens einen Einzelbetrag angeben.';
    }
    if (
      amount.ok &&
      amounts.length > 0 &&
      Object.keys(errors).every((k) => !k.startsWith('party.'))
    ) {
      const sum = sumCents(amounts.map((a) => a.amount));
      if (sum !== amount.value) {
        errors.parties = `Die Einzelbeträge ergeben ${formatEuro(sum)}, der Gesamtbetrag ist ${formatEuro(amount.value)}. Bitte angleichen (Differenz ${formatEuro(subtractCents(amount.value, sum))}).`;
      }
    }
    if (values.providerSharePercent.trim() !== '') {
      consumptionSharePercent = parsePercent(values.providerSharePercent);
      if (consumptionSharePercent === undefined) {
        errors.providerSharePercent =
          'Bitte eine ganze Zahl von 0 bis 100 angeben oder leer lassen.';
      }
    }
    key = { type: 'fixedAmounts', amounts };
  } else {
    const percent = parsePercent(values.consumptionPercent);
    if (percent === undefined) {
      errors.consumptionPercent =
        'Bitte den Verbrauchsanteil als ganze Zahl von 0 bis 100 angeben.';
    }
    const byUnit: Record<string, number> = {};
    for (const unit of units) {
      const parsed = parseWholeNumber(values.unitValues[unit.id] ?? '');
      if (parsed === undefined) {
        errors[`unitValues.${unit.id}`] =
          `Bitte für ${unit.label} den Verbrauch als ganze Zahl angeben (0 oder mehr, ohne Komma, z. B. 12500).`;
      } else {
        byUnit[unit.id] = parsed;
      }
    }
    key = { type: 'heatingSplit', consumptionPercent: percent ?? 0, byUnit };
  }

  if (Object.keys(errors).length > 0 || !amount.ok) return { ok: false, errors };

  const candidate = {
    id: values.id,
    category: values.category,
    label,
    amount: amount.value,
    key,
    agreedInLease: values.agreedInLease,
    ...(labour === undefined ? {} : { householdServicesLabour: labour }),
    ...(consumptionSharePercent === undefined ? {} : { consumptionSharePercent }),
    ...(note === '' ? {} : { note }),
  };
  const parsed = costItemSchema.safeParse(candidate);
  if (!parsed.success) {
    return {
      ok: false,
      errors: { form: parsed.error.issues[0]?.message ?? 'Ungültige Kostenposition.' },
    };
  }
  return { ok: true, item: parsed.data };
}
