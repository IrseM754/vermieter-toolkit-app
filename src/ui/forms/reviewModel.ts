/**
 * Prüfung step (T-45): grouping of validation issues, links to where an issue is fixed, and the
 * finalise rule (SPEC §5: errors block; warnings need the user's explicit confirmation).
 * Pure; the page passes in the draft and today's date.
 */
import type { IsoDate } from '../../core/dates';
import type { CostItem } from '../../core/domain';
import { unverifiedRules, type RuleId } from '../../core/legal/constants';
import type { Severity, ValidationIssue } from '../../core/validation';
import type { StatementDraft } from '../../storage/schema';
import { withReturn } from '../returnPath';
import { isHeatingItem } from './heatingForm';

export const SEVERITY_GROUPS: readonly { severity: Severity; title: string; intro: string }[] = [
  {
    severity: 'error',
    title: 'Fehler',
    intro: 'Diese Punkte müssen behoben werden, bevor die Abrechnung abgeschlossen werden kann.',
  },
  {
    severity: 'warn',
    title: 'Hinweise',
    intro: 'Bitte prüfen. Sie können die Abrechnung trotzdem abschließen, wenn alles stimmt.',
  },
  { severity: 'info', title: 'Zur Information', intro: '' },
];

export function issuesBySeverity(
  issues: readonly ValidationIssue[],
): Record<Severity, ValidationIssue[]> {
  return {
    error: issues.filter((i) => i.severity === 'error'),
    warn: issues.filter((i) => i.severity === 'warn'),
    info: issues.filter((i) => i.severity === 'info'),
  };
}

export interface IssueLink {
  to: string;
  label: string;
}

/** Where the user can fix an issue: the cost item, the tenancy, the property, or nothing. */
export function issueLink(issue: ValidationIssue, draft: StatementDraft): IssueLink | undefined {
  const base = `/abrechnung/${draft.id}`;
  if (issue.costItemId !== undefined) {
    const item: CostItem | undefined = draft.costItems.find((c) => c.id === issue.costItemId);
    if (item === undefined) return undefined;
    return isHeatingItem(item)
      ? { to: `${base}/heizkosten/${item.id}`, label: 'Position bearbeiten' }
      : { to: `${base}/kosten/${item.id}`, label: 'Position bearbeiten' };
  }
  // Property and tenancy pages lead back to the Prüfung step after saving (T-49.13).
  const back = `${base}/pruefung`;
  if (issue.tenancyId !== undefined) {
    return {
      to: withReturn(`/objekte/${draft.propertyId}/mietverhaeltnisse/${issue.tenancyId}`, back),
      label: 'Mietverhältnis bearbeiten',
    };
  }
  if (issue.code === 'property.noSender') {
    return { to: withReturn(`/objekte/${draft.propertyId}`, back), label: 'Absender eintragen' };
  }
  if (issue.unitId !== undefined) {
    return { to: withReturn(`/objekte/${draft.propertyId}`, back), label: 'Objekt bearbeiten' };
  }
  return undefined; // period and deadline issues: nothing to edit in the app
}

/** Rules behind this issue that are not yet confirmed (shown as "Regel noch nicht geprüft"). */
export function issueUnverifiedRules(issue: ValidationIssue): RuleId[] {
  return unverifiedRules(issue.rules);
}

export type FinalizeState =
  { can: false; reason: 'errors' } | { can: false; reason: 'confirmWarnings' } | { can: true };

export function finalizeState(
  issues: readonly ValidationIssue[],
  warningsConfirmed: boolean,
): FinalizeState {
  if (issues.some((i) => i.severity === 'error')) return { can: false, reason: 'errors' };
  if (issues.some((i) => i.severity === 'warn') && !warningsConfirmed) {
    return { can: false, reason: 'confirmWarnings' };
  }
  return { can: true };
}

export function finalizedDraft(draft: StatementDraft, today: IsoDate): StatementDraft {
  // A final statement cannot be saved again, so it keeps a letter date from now on (T-50b).
  return {
    ...draft,
    status: 'final',
    finalizedOn: today,
    statementDate: draft.statementDate ?? today,
  };
}
