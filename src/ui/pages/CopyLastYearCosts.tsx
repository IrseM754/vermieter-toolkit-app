import { useState } from 'react';
import { formatGermanDate } from '../../core/dates';
import type { StatementDraft } from '../../storage/schema';
import { copiedCostItems, previousStatement } from '../forms/statementForm';
import { errorMessage, useLoad, useRepository } from '../repository';

/**
 * T-43d: an empty draft can take over last year's cost items (category, label, key, lease flag).
 * Amounts and yearly values (consumption, provider amounts) start at 0 and must be entered again.
 */
export function CopyLastYearCosts({
  draft,
  onCopied,
}: {
  draft: StatementDraft;
  onCopied: () => void;
}) {
  const repository = useRepository();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const data = useLoad(
    async () => previousStatement(draft, await repository.listStatements(draft.propertyId)),
    `copy-costs/${draft.id}`,
  );
  if (data.state !== 'ready') return null;
  const previous = data.data;
  if (!previous || previous.costItems.length === 0) return null;

  async function copy(from: StatementDraft) {
    setBusy(true);
    setError(undefined);
    try {
      await repository.saveStatement({
        ...draft,
        costItems: copiedCostItems(from, () => crypto.randomUUID()),
      });
      onCopied();
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  }

  return (
    <section className="card" aria-labelledby="copy-costs-heading">
      <h2 id="copy-costs-heading">Kostenpositionen aus dem Vorjahr übernehmen</h2>
      <p>
        Übernimmt die {previous.costItems.length} Positionen aus „{previous.title}“ (
        {formatGermanDate(previous.period.start)} – {formatGermanDate(previous.period.end)}) mit
        Kostenart, Bezeichnung und Schlüssel. Beträge, Verbrauchswerte und Arbeitskosten werden
        nicht übernommen: Sie tragen sie für dieses Jahr neu ein.
      </p>
      <button
        type="button"
        className="button"
        disabled={busy}
        onClick={() => {
          void copy(previous);
        }}
      >
        Kosten aus dem Vorjahr übernehmen
      </button>
      {error && (
        <p role="alert" className="error-text">
          {error}
        </p>
      )}
    </section>
  );
}
