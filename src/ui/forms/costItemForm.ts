/**
 * Cost item form (T-43b): text fields as typed by the user ↔ the CostItem domain object.
 * Pure functions so they can be unit-tested; the React page only wires them to inputs.
 *
 * Keys for heating results (heatingSplit, consumptionByParty, fixedAmounts) are edited on the
 * "Heizkosten" step (T-44). An item that already has such a key keeps it unchanged here.
 */
import { costItemSchema, type CostItem, type DistributionKey, type Unit } from '../../core/domain';
import { formatEuro, parseEuro, type Cents } from '../../core/money';
import { BETRKV_CATEGORIES, CATEGORIES_REQUIRING_CONFIRMATION } from '../../core/legal/constants';
import type { FormErrors } from './propertyForm';
import { parseWholeNumber } from './wholeNumber';

export const SIMPLE_KEY_TYPES = [
  'area',
  'persons',
  'units',
  'mea',
  'consumption',
  'customRatio',
  'direct',
] as const;
export type SimpleKeyType = (typeof SIMPLE_KEY_TYPES)[number];

export const KEY_OPTIONS: readonly { value: SimpleKeyType; label: string; hint: string }[] = [
  {
    value: 'area',
    label: 'Wohnfläche',
    hint: 'Nach m² Wohnfläche und Tagen. Üblicher Schlüssel, wenn nichts anderes vereinbart ist.',
  },
  {
    value: 'persons',
    label: 'Personen',
    hint: 'Nach Personenzahl und Tagen (z. B. Müll, Wasser ohne Zähler).',
  },
  { value: 'units', label: 'Wohneinheiten', hint: 'Jede Wohnung zu gleichen Teilen, nach Tagen.' },
  {
    value: 'mea',
    label: 'Miteigentumsanteile (MEA)',
    hint: 'Nach den Miteigentumsanteilen der Einheiten, z. B. wie in der WEG-Abrechnung.',
  },
  {
    value: 'consumption',
    label: 'Verbrauch je Einheit',
    hint: 'Nach erfasstem Verbrauch je Einheit (z. B. Wasserzähler). Bitte ganze Zahlen eingeben, z. B. Liter statt m³.',
  },
  {
    value: 'customRatio',
    label: 'Vereinbarter Schlüssel',
    hint: 'Eigene Anteile je Einheit, wenn der Mietvertrag einen besonderen Schlüssel festlegt.',
  },
  {
    value: 'direct',
    label: 'Direkt einer Einheit zuordnen',
    hint: 'Die Kosten betreffen nur eine Einheit (z. B. eigener Zähler).',
  },
];

export interface CostItemFormValues {
  id: string;
  category: string;
  label: string;
  amount: string;
  /** 'kept' = a heating key edited elsewhere; it is stored unchanged in `keptKey`. */
  /** '' = not chosen yet: the user must pick the key the lease agrees (LR-06, T-49.8). */
  keyType: SimpleKeyType | 'kept' | '';
  keptKey?: DistributionKey;
  directUnitId: string;
  /** unitId → typed value, for consumption and customRatio. */
  unitValues: Record<string, string>;
  agreedInLease: boolean;
  labour: string;
  note: string;
  /** Heating only, entered on the "Heizkosten" step; kept unchanged here. */
  keptConsumptionSharePercent?: number;
}

export type CostItemFormResult = { ok: true; item: CostItem } | { ok: false; errors: FormErrors };

export function emptyCostItemForm(id: string, units: readonly Unit[]): CostItemFormValues {
  return {
    id,
    category: '',
    label: '',
    amount: '',
    keyType: '',
    directUnitId: units[0]?.id ?? '',
    unitValues: Object.fromEntries(units.map((u) => [u.id, ''])),
    agreedInLease: false,
    labour: '',
    note: '',
  };
}

function isSimpleKeyType(type: string): type is SimpleKeyType {
  return (SIMPLE_KEY_TYPES as readonly string[]).includes(type);
}

/** Plain amount without the euro sign, e.g. "1.234,56". */
function amountText(value: Cents): string {
  return formatEuro(value, { withSymbol: false });
}

/**
 * Category picked for a NEW item (T-49.8, review M6): the lease box starts unticked for the
 * categories LR-01 says always need confirmation (Nr. 15, Nr. 17) and for non-operating costs,
 * ticked for the other § 2 BetrKV categories. Existing items keep what the user chose.
 */
export function withCategory(
  values: CostItemFormValues,
  category: string,
  isNew: boolean,
): CostItemFormValues {
  if (!isNew) return { ...values, category };
  const known = BETRKV_CATEGORIES.some((c) => c.key === category);
  const needsConfirmation = (CATEGORIES_REQUIRING_CONFIRMATION as readonly string[]).includes(
    category,
  );
  return { ...values, category, agreedInLease: known && !needsConfirmation };
}

export function costItemToForm(item: CostItem, units: readonly Unit[]): CostItemFormValues {
  const values = emptyCostItemForm(item.id, units);
  values.category = item.category;
  values.label = item.label;
  values.amount = amountText(item.amount);
  values.agreedInLease = item.agreedInLease;
  values.labour =
    item.householdServicesLabour === undefined ? '' : amountText(item.householdServicesLabour);
  values.note = item.note ?? '';
  if (item.consumptionSharePercent !== undefined) {
    values.keptConsumptionSharePercent = item.consumptionSharePercent;
  }
  const key = item.key;
  if (key.type === 'direct') {
    values.keyType = 'direct';
    values.directUnitId = key.unitId;
  } else if (key.type === 'consumption' || key.type === 'customRatio') {
    values.keyType = key.type;
    for (const [unitId, weight] of Object.entries(key.byUnit)) {
      values.unitValues[unitId] = String(weight);
    }
  } else if (isSimpleKeyType(key.type)) {
    values.keyType = key.type;
  } else {
    values.keyType = 'kept';
    values.keptKey = key;
  }
  return values;
}

function parseUnitValues(
  values: CostItemFormValues,
  units: readonly Unit[],
  errors: FormErrors,
): Record<string, number> {
  const byUnit: Record<string, number> = {};
  units.forEach((unit) => {
    const parsed = parseWholeNumber(values.unitValues[unit.id] ?? '');
    if (parsed === undefined) {
      errors[`unitValues.${unit.id}`] =
        `Bitte für ${unit.label} eine ganze Zahl angeben (0 oder mehr, ohne Komma, z. B. 12500).`;
    } else {
      byUnit[unit.id] = parsed;
    }
  });
  return byUnit;
}

function buildKey(
  values: CostItemFormValues,
  units: readonly Unit[],
  errors: FormErrors,
): DistributionKey | undefined {
  switch (values.keyType) {
    case '':
      errors.keyType = 'Bitte den Verteilerschlüssel wählen, der im Mietvertrag vereinbart ist.';
      return undefined;
    case 'kept':
      return values.keptKey;
    case 'direct':
      if (!units.some((u) => u.id === values.directUnitId)) {
        errors.directUnitId = 'Bitte eine Einheit auswählen.';
        return undefined;
      }
      return { type: 'direct', unitId: values.directUnitId };
    case 'consumption':
    case 'customRatio':
      return { type: values.keyType, byUnit: parseUnitValues(values, units, errors) };
    case 'mea':
      if (units.some((u) => u.mea === undefined)) {
        errors.keyType =
          'Für diesen Schlüssel braucht jede Einheit Miteigentumsanteile. Bitte beim Objekt ergänzen.';
      }
      return { type: 'mea' };
    default:
      return { type: values.keyType };
  }
}

export function formToCostItem(
  values: CostItemFormValues,
  units: readonly Unit[],
): CostItemFormResult {
  const errors: FormErrors = {};
  if (values.category === '') errors.category = 'Bitte eine Kostenart auswählen.';
  const label = values.label.trim();
  if (label === '') errors.label = 'Bitte eine Bezeichnung angeben, z. B. „Grundsteuer 2025“.';
  else if (label.length > 200) errors.label = 'Höchstens 200 Zeichen.';

  const amount = parseEuro(values.amount);
  if (!amount.ok) errors.amount = 'Bitte einen Betrag angeben, z. B. 1.234,56.';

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

  const key = buildKey(values, units, errors);
  if (Object.keys(errors).length > 0 || !amount.ok || key === undefined) {
    return { ok: false, errors };
  }

  const candidate = {
    id: values.id,
    category: values.category,
    label,
    amount: amount.value,
    key,
    agreedInLease: values.agreedInLease,
    ...(labour === undefined ? {} : { householdServicesLabour: labour }),
    ...(note === '' ? {} : { note }),
    ...(values.keptConsumptionSharePercent === undefined
      ? {}
      : { consumptionSharePercent: values.keptConsumptionSharePercent }),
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
