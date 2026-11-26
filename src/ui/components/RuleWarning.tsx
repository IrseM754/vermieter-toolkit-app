import { unverifiedRules, type RuleId } from '../../core/legal/constants';

/**
 * "Regel noch nicht geprüft" development warning (CLAUDE.md §3, T-47): shown for every calculation
 * that uses a rule still marked VERIFY in docs/LEGAL_RULES.md. Renders nothing once all are OK.
 */
export function RuleWarning({ rules }: { rules: Iterable<RuleId> }) {
  const open = unverifiedRules(rules);
  if (open.length === 0) return null;
  return (
    <p className="card dev-warning" role="note">
      <strong>Regel noch nicht geprüft:</strong> Diese Berechnung verwendet Rechenregeln, die noch
      nicht rechtlich bestätigt sind ({open.join(', ')}).
    </p>
  );
}

/** Inline "Regel noch nicht geprüft (LR-xx)" tag next to a single statement. */
export function RuleTag({ rules }: { rules: Iterable<RuleId> }) {
  const open = unverifiedRules(rules);
  if (open.length === 0) return null;
  return <span className="rule-tag">Regel noch nicht geprüft ({open.join(', ')})</span>;
}
