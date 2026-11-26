/**
 * "Neue Abrechnung" form (T-43a): property + billing period → a new statement draft.
 * Pure; `today` is passed in by the page.
 */
import {
  addDays,
  formatGermanDate,
  overlap,
  makeDate,
  parseGermanDate,
  type DateInterval,
  type IsoDate,
} from '../../core/dates';
import type { CostItem } from '../../core/domain';
import { cents } from '../../core/money';
import type { StatementDraft } from '../../storage/schema';
import type { FormErrors } from './propertyForm';

export interface NewStatementValues {
  propertyId: string;
  start: string;
  end: string;
}

/** Default: the previous calendar year, the most common billing period. */
export function newStatementDefaults(today: IsoDate, propertyId: string): NewStatementValues {
  const year = Number(today.slice(0, 4)) - 1;
  return {
    propertyId,
    start: formatGermanDate(makeDate(year, 1, 1)),
    end: formatGermanDate(makeDate(year, 12, 31)),
  };
}

/** "Abrechnung 2025" for a calendar year, otherwise "Abrechnung 01.07.2024 – 30.06.2025". */
export function statementTitle(period: DateInterval): string {
  const year = period.start.slice(0, 4);
  const isCalendarYear =
    period.start.endsWith('-01-01') && period.end === makeDate(Number(year), 12, 31);
  return isCalendarYear
    ? `Abrechnung ${year}`
    : `Abrechnung ${formatGermanDate(period.start)} – ${formatGermanDate(period.end)}`;
}

export type NewStatementResult =
  { ok: true; draft: StatementDraft } | { ok: false; errors: FormErrors };

const DATE_HINT = 'Bitte ein Datum im Format TT.MM.JJJJ angeben, z. B. 01.01.2025.';

export function formToNewStatement(
  values: NewStatementValues,
  statementId: string,
): NewStatementResult {
  const errors: FormErrors = {};
  if (values.propertyId === '') errors.propertyId = 'Bitte ein Objekt auswählen.';
  const start = parseGermanDate(values.start);
  const end = parseGermanDate(values.end);
  if (start === null) errors.start = DATE_HINT;
  if (end === null) errors.end = DATE_HINT;
  if (start !== null && end !== null && end < start) {
    errors.end = 'Das Ende des Zeitraums liegt vor dem Beginn.';
  }
  // A period of more than 12 months is reported on the "Prüfung" step (LR-02); here only obvious
  // typos are caught (e.g. a wrong year), so nothing silently gets a multi-year period.
  if (start !== null && end !== null && end > addDays(start, 2 * 366)) {
    errors.end = 'Der Zeitraum ist länger als zwei Jahre. Bitte die Jahreszahlen prüfen.';
  }
  if (Object.keys(errors).length > 0 || start === null || end === null) {
    return { ok: false, errors };
  }
  const period = { start, end };
  return {
    ok: true,
    draft: {
      id: statementId,
      propertyId: values.propertyId,
      title: statementTitle(period),
      period,
      costItems: [],
      status: 'draft',
    },
  };
}

/** Today's date in the user's local time zone (UI only; core never reads the clock). */
export function localToday(now: Date): IsoDate {
  return makeDate(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

/** Existing statements of the property whose period overlaps the new one (T-49.15). */
export function overlappingStatements(
  values: NewStatementValues,
  existing: readonly StatementDraft[],
): StatementDraft[] {
  const start = parseGermanDate(values.start);
  const end = parseGermanDate(values.end);
  if (start === null || end === null || end < start) return [];
  return existing.filter(
    (s) => s.propertyId === values.propertyId && overlap(s.period, { start, end }) !== null,
  );
}

/**
 * The statement to compare with for the year-over-year check (T-49.15): the latest FINAL statement
 * that ended before this one started; a draft only if there is no final one.
 */
export function previousStatement(
  draft: StatementDraft,
  statements: readonly StatementDraft[],
): StatementDraft | undefined {
  const earlier = statements
    .filter((s) => s.id !== draft.id && s.period.end < draft.period.start)
    .sort((a, b) => (a.period.end < b.period.end ? 1 : a.period.end > b.period.end ? -1 : 0));
  return earlier.find((s) => s.status === 'final') ?? earlier[0];
}

/**
 * A new draft to correct a finalised statement (T-45b). The final statement stays unchanged; the
 * copy keeps period, costs, received payments and letter texts, and is computed from the current
 * property and tenancies (no snapshot), so the user can fix those too.
 */
export function correctionCopy(final: StatementDraft, newId: string): StatementDraft {
  const copy: StatementDraft = {
    id: newId,
    propertyId: final.propertyId,
    title: `${final.title} (Korrektur)`.slice(0, 200),
    period: final.period,
    costItems: final.costItems,
    status: 'draft',
  };
  if (final.advancesReceived !== undefined) copy.advancesReceived = final.advancesReceived;
  if (final.letter !== undefined) copy.letter = final.letter;
  return copy;
}

/**
 * Cost items of last year's statement as a starting point (T-43d). Category, label, key and lease
 * flag are kept; every amount is set to 0 and every per-year value (consumption, readings, provider
 * amounts, § 35a labour, provider %) is cleared, so nothing from last year can slip into this year's
 * numbers unnoticed. Prüfung reports the 0-€ items until the user enters this year's amounts.
 */
export function copiedCostItems(previous: StatementDraft, newId: () => string): CostItem[] {
  return previous.costItems.map((item) => {
    const copy: CostItem = {
      id: newId(),
      category: item.category,
      label: item.label,
      amount: cents(0),
      key: clearedKey(item.key),
      agreedInLease: item.agreedInLease,
    };
    if (item.note !== undefined) copy.note = item.note;
    return copy;
  });
}

function clearedKey(key: CostItem['key']): CostItem['key'] {
  switch (key.type) {
    case 'consumption':
      return { type: 'consumption', byUnit: {} };
    case 'heatingSplit':
      return { ...key, byUnit: {} };
    case 'fixedAmounts':
      // The schema needs at least one party; keep last year's parties with 0 so nothing carries over.
      return {
        type: 'fixedAmounts',
        amounts: key.amounts.map((a) => ({ party: a.party, amount: cents(0) })),
      };
    case 'consumptionByParty':
      return {
        type: 'consumptionByParty',
        readings: key.readings.map((r) => ({ party: r.party, value: 0 })),
      };
    default:
      return key;
  }
}
