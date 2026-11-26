import { useState } from 'react';
import { Link } from 'react-router-dom';
import { formatGermanDate } from '../../core/dates';
import { useConfirmDialog } from '../components/useConfirmDialog';
import { amountsByCategory, validateStatement } from '../../core/validation';
import type { StatementDraft } from '../../storage/schema';
import { localToday, previousStatement } from '../forms/statementForm';
import {
  finalizedDraft,
  finalizeState,
  issueLink,
  issuesBySeverity,
  issueUnverifiedRules,
  SEVERITY_GROUPS,
} from '../forms/reviewModel';
import { errorMessage, useLoad, useRepository } from '../repository';

/** Wizard step 6 (T-45): all validation results; finalise only without errors. */
export function ReviewStep({
  draft: initialDraft,
  onFinalized,
}: {
  draft: StatementDraft;
  /** Called after the statement was finalised, so the wizard can reload. */
  onFinalized?: () => void;
}) {
  const repository = useRepository();
  const [draft, setDraft] = useState(initialDraft);
  const [confirmed, setConfirmed] = useState(false);
  const [askFinal, setAskFinal, askFinalTrigger] = useConfirmDialog();
  const [saveError, setSaveError] = useState<string>();
  const today = localToday(new Date());

  const data = useLoad(async () => {
    const input = await repository.loadStatementInput(initialDraft.id);
    // Last year's statement of the same property, for the year-over-year plausibility check.
    const previous = previousStatement(
      initialDraft,
      await repository.listStatements(initialDraft.propertyId),
    );
    return { input, previous };
  }, `review/${initialDraft.id}`);

  if (data.state === 'loading') return <p>Wird geprüft …</p>;
  if (data.state === 'error') {
    return (
      <p role="alert" className="error-text">
        {data.message}
      </p>
    );
  }
  const { input, previous } = data.data;
  const issues = validateStatement(input, {
    today,
    ...(previous ? { previousAmountsByCategory: amountsByCategory(previous.costItems) } : {}),
  });
  const groups = issuesBySeverity(issues);
  const state = finalizeState(issues, confirmed);
  const isFinal = draft.status === 'final';

  async function finalize() {
    setSaveError(undefined);
    try {
      setDraft(await repository.saveStatement(finalizedDraft(draft, today)));
      setAskFinal(false);
      onFinalized?.();
    } catch (error) {
      setSaveError(errorMessage(error));
    }
  }

  return (
    <>
      {issues.length === 0 ? (
        <p className="card">Keine Fehler oder Hinweise gefunden.</p>
      ) : (
        <p>
          {groups.error.length} Fehler, {groups.warn.length}{' '}
          {groups.warn.length === 1 ? 'Hinweis' : 'Hinweise'}
          {previous ? ` (Vergleich mit „${previous.title}“)` : ''}.
        </p>
      )}
      {SEVERITY_GROUPS.map(({ severity, title, intro }) => {
        const list = groups[severity];
        if (list.length === 0) return null;
        return (
          <section key={severity} aria-labelledby={`review-${severity}`}>
            <h3 id={`review-${severity}`}>{title}</h3>
            {intro && <p className="muted">{intro}</p>}
            <ul className="issue-list">
              {list.map((issue, index) => {
                const link = issueLink(issue, draft);
                const unverified = issueUnverifiedRules(issue);
                return (
                  <li key={`${issue.code}-${String(index)}`} className={`issue issue-${severity}`}>
                    {issue.message}
                    {link && (
                      <>
                        {' '}
                        <Link to={link.to}>{link.label}</Link>
                      </>
                    )}
                    {unverified.length > 0 && (
                      <span className="rule-tag">
                        Regel noch nicht geprüft ({unverified.join(', ')})
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}

      <section className="card" aria-labelledby="finalize-title">
        <h3 id="finalize-title">Abrechnung abschließen</h3>
        {isFinal ? (
          <p role="status">
            Abgeschlossen am {draft.finalizedOn ? formatGermanDate(draft.finalizedOn) : '–'}. Die
            Abrechnung kann nicht mehr geändert werden.
          </p>
        ) : (
          <>
            {state.can === false && state.reason === 'errors' && (
              <p>Bitte zuerst die Fehler beheben.</p>
            )}
            {groups.error.length === 0 && groups.warn.length > 0 && (
              <div className="field checkbox-field">
                <label>
                  <input
                    type="checkbox"
                    checked={confirmed}
                    onChange={(e) => {
                      setConfirmed(e.target.checked);
                    }}
                  />{' '}
                  Ich habe alle Hinweise gelesen und geprüft.
                </label>
              </div>
            )}
            {!askFinal ? (
              <button
                ref={askFinalTrigger}
                type="button"
                className="button"
                disabled={!state.can}
                onClick={() => {
                  setAskFinal(true);
                }}
              >
                Abrechnung abschließen …
              </button>
            ) : (
              <div role="alertdialog" aria-labelledby="final-question">
                <p id="final-question">
                  Nach dem Abschließen können Kosten, Zahlungen sowie die Angaben zu Objekt und
                  Mietern für diese Abrechnung nicht mehr geändert werden. Datum und Text des
                  Schreibens können Sie im Schritt „PDF erzeugen“ weiterhin anpassen. Jetzt
                  abschließen?
                </p>
                <button
                  type="button"
                  className="button"
                  onClick={() => {
                    void finalize();
                  }}
                >
                  Ja, abschließen
                </button>{' '}
                <button
                  type="button"
                  autoFocus
                  className="button secondary"
                  onClick={() => {
                    setAskFinal(false);
                  }}
                >
                  Noch nicht
                </button>
              </div>
            )}
            {saveError && (
              <p role="alert" className="error-text">
                {saveError}
              </p>
            )}
          </>
        )}
      </section>
    </>
  );
}
