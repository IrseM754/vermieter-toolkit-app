/**
 * Tenancy form (T-42a): text fields ↔ the Tenancy domain object. Pure, unit-tested.
 *
 * Person counts and advance payments are step functions over time. The first row always applies
 * from the start of the tenancy (no date field); every further row has its own "ab" date. Rows are
 * sorted by date when saving, so the user may add changes in any order.
 */
import { formatGermanDate, parseGermanDate, type IsoDate } from '../../core/dates';
import { tenancySchema, type CostCategory, type Tenancy } from '../../core/domain';
import { formatEuro, parseEuro } from '../../core/money';
import type { FormErrors } from './propertyForm';

export interface ChangeRow {
  key: string;
  /** "" for the first row (= from the start of the tenancy). */
  from: string;
  value: string;
}

export interface TenancyFormValues {
  unitId: string;
  tenantNames: string; // one name per line
  start: string;
  end: string;
  ownUse: boolean;
  persons: ChangeRow[];
  advances: ChangeRow[];
  /** T-42b / T-22.4: false = not recorded yet (every category counts as agreed). */
  leaseCategoriesRecorded: boolean;
  leaseCategories: CostCategory[];
  /** Forwarding address after moving out; all three or none. */
  mailingStreet: string;
  mailingZip: string;
  mailingCity: string;
}

export type TenancyFormResult = { ok: true; tenancy: Tenancy } | { ok: false; errors: FormErrors };

export function newTenancyForm(unitId: string, rowKey: () => string): TenancyFormValues {
  return {
    unitId,
    tenantNames: '',
    start: '',
    end: '',
    ownUse: false,
    persons: [{ key: rowKey(), from: '', value: '1' }],
    advances: [{ key: rowKey(), from: '', value: '' }],
    leaseCategoriesRecorded: false,
    leaseCategories: [],
    mailingStreet: '',
    mailingZip: '',
    mailingCity: '',
  };
}

export function tenancyToForm(tenancy: Tenancy, rowKey: () => string): TenancyFormValues {
  const rows = <T extends { from: IsoDate }>(entries: readonly T[], show: (e: T) => string) =>
    entries.map((e, i) => ({
      key: rowKey(),
      from: i === 0 ? '' : formatGermanDate(e.from),
      value: show(e),
    }));
  return {
    unitId: tenancy.unitId,
    tenantNames: tenancy.tenantNames.join('\n'),
    start: formatGermanDate(tenancy.start),
    end: tenancy.end === null ? '' : formatGermanDate(tenancy.end),
    ownUse: tenancy.ownUse === true,
    persons: rows(tenancy.personCounts, (p) => String(p.persons)),
    leaseCategoriesRecorded: tenancy.agreedCategories !== undefined,
    leaseCategories: tenancy.agreedCategories ?? [],
    mailingStreet: tenancy.mailingAddress?.street ?? '',
    mailingZip: tenancy.mailingAddress?.zip ?? '',
    mailingCity: tenancy.mailingAddress?.city ?? '',
    advances: rows(tenancy.advancePayments, (a) => formatEuro(a.monthly, { withSymbol: false })),
  };
}

const DATE_HINT = 'Bitte ein Datum im Format TT.MM.JJJJ angeben, z. B. 01.03.2024.';

/**
 * Parse one history (persons or advances). Returns rows sorted by date; errors use the field
 * names "<list>.<index>.from" / "<list>.<index>.value" of the ORIGINAL row order.
 */
function parseRows<V>(
  list: 'persons' | 'advances',
  rows: readonly ChangeRow[],
  start: IsoDate | null,
  end: IsoDate | null,
  parseValue: (text: string) => V | string,
  errors: FormErrors,
): { from: IsoDate; value: V }[] {
  const parsed: { from: IsoDate; value: V }[] = [];
  const seen = new Set<string>();
  rows.forEach((row, index) => {
    const field = `${list}.${String(index)}`;
    const value = parseValue(row.value);
    if (typeof value === 'string') errors[`${field}.value`] = value;
    let from: IsoDate | null = start;
    if (index > 0) {
      from = parseGermanDate(row.from);
      if (from === null) errors[`${field}.from`] = DATE_HINT;
      else if (start !== null && from <= start)
        errors[`${field}.from`] = 'Eine Änderung muss nach dem Mietbeginn liegen.';
      else if (end !== null && from > end)
        errors[`${field}.from`] = 'Diese Änderung liegt nach dem Mietende.';
      else if (seen.has(from))
        errors[`${field}.from`] = 'Für dieses Datum gibt es schon einen Eintrag.';
    }
    if (from !== null) seen.add(from);
    if (from !== null && typeof value !== 'string') parsed.push({ from, value });
  });
  return parsed.sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0));
}

function parsePersons(text: string): number | string {
  const t = text.trim();
  if (!/^\d{1,2}$/.test(t)) return 'Bitte die Anzahl der Personen als ganze Zahl angeben.';
  return Number(t);
}

function parseMonthly(text: string): number | string {
  if (text.trim() === '') return 'Bitte die monatliche Vorauszahlung angeben (0 wenn keine).';
  const result = parseEuro(text);
  if (!result.ok) return result.error;
  if (result.value < 0) return 'Die Vorauszahlung kann nicht negativ sein.';
  return result.value;
}

export function formToTenancy(values: TenancyFormValues, tenancyId: string): TenancyFormResult {
  const errors: FormErrors = {};
  const tenantNames = values.tenantNames
    .split('\n')
    .map((n) => n.trim())
    .filter((n) => n !== '');
  if (tenantNames.length === 0) {
    errors.tenantNames = values.ownUse
      ? 'Bitte angeben, wer die Einheit selbst nutzt (z. B. Ihren Namen).'
      : 'Bitte mindestens einen Mieter angeben.';
  }
  if (values.unitId === '') errors.unitId = 'Bitte die Einheit auswählen.';

  const start = parseGermanDate(values.start);
  if (start === null) errors.start = DATE_HINT;
  let end: IsoDate | null = null;
  if (values.end.trim() !== '') {
    end = parseGermanDate(values.end);
    if (end === null) errors.end = DATE_HINT;
    else if (start !== null && end < start) errors.end = 'Das Mietende liegt vor dem Mietbeginn.';
  }

  const persons = parseRows('persons', values.persons, start, end, parsePersons, errors);
  const advances = values.ownUse
    ? []
    : parseRows('advances', values.advances, start, end, parseMonthly, errors);

  const mailing = [values.mailingStreet, values.mailingZip, values.mailingCity].map((v) =>
    v.trim(),
  );
  const mailingFilled = mailing.filter((v) => v !== '').length;
  if (mailingFilled > 0 && mailingFilled < 3) {
    errors.mailing = 'Bitte die neue Anschrift vollständig ausfüllen oder ganz leer lassen.';
  }

  if (Object.keys(errors).length > 0 || start === null) return { ok: false, errors };

  const parsed = tenancySchema.safeParse({
    id: tenancyId,
    unitId: values.unitId,
    tenantNames,
    start,
    end,
    personCounts: persons.map((p) => ({ from: p.from, persons: p.value })),
    advancePayments: advances.map((a) => ({ from: a.from, monthly: a.value })),
    ...(values.ownUse ? { ownUse: true } : {}),
    ...(values.leaseCategoriesRecorded ? { agreedCategories: [...values.leaseCategories] } : {}),
    ...(mailingFilled === 3
      ? { mailingAddress: { street: mailing[0], zip: mailing[1], city: mailing[2] } }
      : {}),
  });
  if (!parsed.success) {
    return { ok: false, errors: { form: 'Die Angaben sind unvollständig. Bitte prüfen.' } };
  }
  return { ok: true, tenancy: parsed.data };
}

export interface TenancyFormWarnings {
  leaseCategories?: string;
  ownUseAdvances?: string;
  persons?: string;
}

/**
 * Non-blocking hints while editing a tenancy (T-49.19, review L9–L11): the form still saves, but
 * the user should know what the input means for the statement.
 */
export function tenancyFormWarnings(values: TenancyFormValues): TenancyFormWarnings {
  const warnings: TenancyFormWarnings = {};
  if (!values.ownUse && values.leaseCategoriesRecorded && values.leaseCategories.length === 0) {
    warnings.leaseCategories =
      'Es ist keine Kostenart angekreuzt. Dann tragen Sie alle Betriebskosten dieses Mieters selbst.';
  }
  if (values.ownUse && values.advances.some((row) => row.value.trim() !== '')) {
    warnings.ownUseAdvances =
      'Bei Eigennutzung werden die eingetragenen Vorauszahlungen nicht gespeichert.';
  }
  if (values.persons.some((row) => /^0+$/.test(row.value.trim()))) {
    warnings.persons =
      '0 Personen: Für diese Zeit trägt der Haushalt keine Kosten, die nach Personen verteilt werden.';
  }
  return warnings;
}
