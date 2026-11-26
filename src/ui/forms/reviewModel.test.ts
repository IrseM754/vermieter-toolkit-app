import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { isoDate } from '../../core/dates';
import { cents } from '../../core/money';
import type { Severity, ValidationIssue } from '../../core/validation';
import type { StatementDraft } from '../../storage/schema';
import {
  finalizedDraft,
  finalizeState,
  issueLink,
  issuesBySeverity,
  issueUnverifiedRules,
} from './reviewModel';

const draft: StatementDraft = {
  id: 's1',
  propertyId: 'p1',
  title: 'Abrechnung 2025',
  period: { start: isoDate('2025-01-01'), end: isoDate('2025-12-31') },
  costItems: [
    {
      id: 'c1',
      category: 'grundsteuer',
      label: 'Grundsteuer',
      amount: cents(100),
      key: { type: 'area' },
      agreedInLease: true,
    },
    {
      id: 'h1',
      category: 'heizung',
      label: 'Heizung',
      amount: cents(100),
      key: { type: 'fixedAmounts', amounts: [{ party: { kind: 'landlord' }, amount: cents(100) }] },
      agreedInLease: true,
    },
  ],
  status: 'draft',
};

const issue = (severity: Severity, extra: Partial<ValidationIssue> = {}): ValidationIssue => ({
  severity,
  code: 'x.y',
  message: 'm',
  rules: [],
  ...extra,
});

describe('review model (T-45)', () => {
  it('links issues to where they are fixed', () => {
    expect(issueLink(issue('warn', { costItemId: 'c1' }), draft)?.to).toBe(
      '/abrechnung/s1/kosten/c1',
    );
    expect(issueLink(issue('warn', { costItemId: 'h1' }), draft)?.to).toBe(
      '/abrechnung/s1/heizkosten/h1',
    );
    expect(issueLink(issue('warn', { costItemId: 'gone' }), draft)).toBeUndefined();
    expect(issueLink(issue('warn', { tenancyId: 't1' }), draft)?.to).toBe(
      '/objekte/p1/mietverhaeltnisse/t1?zurueck=%2Fabrechnung%2Fs1%2Fpruefung',
    );
    expect(issueLink(issue('error', { unitId: 'u1' }), draft)?.to).toBe(
      '/objekte/p1?zurueck=%2Fabrechnung%2Fs1%2Fpruefung',
    );
    expect(issueLink(issue('error', { code: 'period.tooLong' }), draft)).toBeUndefined();
    expect(issueLink(issue('error', { code: 'property.noSender' }), draft)?.to).toBe(
      '/objekte/p1?zurueck=%2Fabrechnung%2Fs1%2Fpruefung',
    );
  });

  it('marks rules that are still VERIFY', () => {
    expect(issueUnverifiedRules(issue('warn', { rules: ['LR-07', 'LR-01', 'LR-07'] }))).toEqual([
      'LR-01',
      'LR-07',
    ]);
  });

  it('errors block finalising; warnings need confirmation; info never blocks', () => {
    expect(finalizeState([issue('error'), issue('warn')], true)).toEqual({
      can: false,
      reason: 'errors',
    });
    expect(finalizeState([issue('warn')], false)).toEqual({
      can: false,
      reason: 'confirmWarnings',
    });
    expect(finalizeState([issue('warn'), issue('info')], true)).toEqual({ can: true });
    expect(finalizeState([issue('info')], false)).toEqual({ can: true });
  });

  it('finalising sets status, date and (if missing) the letter date', () => {
    expect(finalizedDraft(draft, isoDate('2026-03-01'))).toEqual({
      ...draft,
      status: 'final',
      finalizedOn: '2026-03-01',
      statementDate: '2026-03-01',
    });
    const dated = { ...draft, statementDate: isoDate('2026-02-20') };
    expect(finalizedDraft(dated, isoDate('2026-03-01')).statementDate).toBe('2026-02-20');
  });

  it('grouping keeps every issue exactly once, in order (property)', () => {
    fc.assert(
      fc.property(
        fc.array(fc.constantFrom<Severity>('error', 'warn', 'info')),
        fc.boolean(),
        (severities, confirmed) => {
          const issues = severities.map((s, i) => issue(s, { code: `c${String(i)}` }));
          const groups = issuesBySeverity(issues);
          const all = [...groups.error, ...groups.warn, ...groups.info];
          expect(all.length).toBe(issues.length);
          for (const s of ['error', 'warn', 'info'] as const) {
            expect(groups[s]).toEqual(issues.filter((i) => i.severity === s));
          }
          // Never finalisable with an error, whatever the confirmation.
          if (groups.error.length > 0) expect(finalizeState(issues, confirmed).can).toBe(false);
        },
      ),
    );
  });
});
