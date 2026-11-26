/**
 * PDF step (T-50b): the letter date and the messages when a document cannot be built. Pure.
 */
import {
  formatGermanDate,
  parseGermanDate,
  type DateInterval,
  type IsoDate,
} from '../../core/dates';
import type { RuleId } from '../../core/legal/constants';
import { statementDeadline } from '../../core/validation';
import type { BuildDocumentResult } from '../../pdf/statementDocument';
import type { StatementDraft } from '../../storage/schema';

/** Initial text of the date field: the stored letter date, else today. */
export function statementDateField(draft: StatementDraft, today: IsoDate): string {
  return formatGermanDate(draft.statementDate ?? draft.finalizedOn ?? today);
}

/** Optional due date: empty is fine, otherwise a valid TT.MM.JJJJ (T-54.9). */
export function parseOptionalDueDate(
  text: string,
): { ok: true; date: IsoDate | undefined } | { ok: false; error: string } {
  if (text.trim() === '') return { ok: true, date: undefined };
  const date = parseGermanDate(text.trim());
  return date === null
    ? { ok: false, error: 'Bitte das Zahlungsziel als TT.MM.JJJJ angeben oder leer lassen.' }
    : { ok: true, date };
}

export type ParsedStatementDate = { ok: true; date: IsoDate } | { ok: false; error: string };

export function parseStatementDate(text: string): ParsedStatementDate {
  const date = parseGermanDate(text.trim());
  return date === null
    ? { ok: false, error: 'Bitte das Datum des Schreibens als TT.MM.JJJJ angeben.' }
    : { ok: true, date };
}

/** Why a tenant's PDF cannot be built, in words for the landlord. */
export function documentProblem(
  reason: Extract<BuildDocumentResult, { ok: false }>['reason'],
): string {
  switch (reason) {
    case 'noSender':
      return 'Für das Schreiben fehlt der Absender. Bitte beim Objekt Ihren Namen und Ihre Anschrift eintragen.';
    case 'noStatementDate':
      return 'Bitte das Datum des Schreibens angeben.';
    case 'unknownCostItem':
      return 'Eine Kostenposition fehlt in der Abrechnung. Bitte die Prüfung erneut aufrufen.';
  }
}

export type LetterValues = NonNullable<StatementDraft['letter']>;

/** True if date or texts differ from what is stored (field by field, T-54.22). */
export function letterChanged(draft: StatementDraft, date: IsoDate, letter: LetterValues): boolean {
  const stored = draft.letter;
  return (
    draft.statementDate !== date ||
    stored === undefined ||
    stored.intro !== letter.intro ||
    stored.closing !== letter.closing ||
    stored.householdServices !== letter.householdServices ||
    (stored.objectionNote ?? false) !== (letter.objectionNote ?? false) ||
    stored.dueDate !== letter.dueDate ||
    (stored.bankDetails ?? '') !== (letter.bankDetails ?? '') ||
    (stored.creditText ?? '') !== (letter.creditText ?? '')
  );
}

export interface LetterDateWarning {
  text: string;
  rules: readonly RuleId[];
}

/**
 * Plausibility of the letter date (T-54.8, review M8). The deadline check in Prüfung uses today; the
 * letter date can differ, so it is checked here too. Warnings only: the user decides.
 */
export function letterDateWarnings(
  date: IsoDate,
  period: DateInterval,
  hasNachzahlung: boolean,
): LetterDateWarning[] {
  const warnings: LetterDateWarning[] = [];
  if (date <= period.end) {
    warnings.push({
      text: 'Das Datum liegt nicht nach dem Ende des Abrechnungszeitraums. Bitte prüfen.',
      rules: ['LR-02'],
    });
  }
  const deadline = statementDeadline(period);
  if (date > deadline && hasNachzahlung) {
    warnings.push({
      text: `Das Datum liegt nach der Abrechnungsfrist (${formatGermanDate(deadline)}). Eine Nachzahlung kann dann in der Regel nicht mehr verlangt werden.`,
      rules: ['LR-03', 'LR-14'],
    });
  }
  return warnings;
}

/** Rules behind what the PDF actually prints (T-54.23): LR-09 only with the § 35a table, LR-13 only with the note. */
export function printedRules(rulesUsed: readonly RuleId[], letter: LetterValues): RuleId[] {
  return rulesUsed
    .filter(
      (rule) =>
        (rule !== 'LR-09' || letter.householdServices) &&
        (rule !== 'LR-13' || letter.objectionNote === true),
    )
    .concat(letter.objectionNote === true && !rulesUsed.includes('LR-13') ? ['LR-13'] : []);
}
