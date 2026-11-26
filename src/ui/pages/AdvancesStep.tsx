import { useState } from 'react';
import { Link } from 'react-router-dom';
import { summarizeAdvances, tenancyRangeInPeriod } from '../../core/advances';
import { formatGermanDate } from '../../core/dates';
import type { Property, Tenancy } from '../../core/domain';
import { formatEuro, parseEuro } from '../../core/money';
import type { StatementDraft } from '../../storage/schema';
import { RuleWarning } from '../components/RuleWarning';
import { TextField } from '../components/TextField';
import { advancesToForm, formToAdvancesReceived, receivedAmountHint } from '../forms/advancesForm';
import type { FormErrors } from '../forms/propertyForm';
import { errorMessage, useRepository } from '../repository';

const MONTHS = [
  'Jan.',
  'Feb.',
  'März',
  'Apr.',
  'Mai',
  'Juni',
  'Juli',
  'Aug.',
  'Sept.',
  'Okt.',
  'Nov.',
  'Dez.',
];

function monthName(yyyyMm: string): string {
  return `${MONTHS[Number(yyyyMm.slice(5, 7)) - 1] ?? yyyyMm} ${yyyyMm.slice(0, 4)}`;
}

interface Props {
  draft: StatementDraft;
  property: Property;
  tenancies: Tenancy[];
}

/** Wizard step 5 (T-44c): scheduled advances per tenancy, optional amount actually received. */
export function AdvancesStep({ draft: initialDraft, property, tenancies }: Props) {
  const repository = useRepository();
  const [draft, setDraft] = useState(initialDraft);
  const period = draft.period;
  const readOnly = draft.status === 'final';
  const billed = tenancies.filter(
    (t) => t.ownUse !== true && tenancyRangeInPeriod(t, period) !== null,
  );
  const ids = billed.map((t) => t.id);
  const [values, setValues] = useState(() => advancesToForm(draft.advancesReceived, ids));
  const [errors, setErrors] = useState<FormErrors>({});
  const [status, setStatus] = useState<{ kind: 'saved' } | { kind: 'error'; message: string }>();
  const unitLabel = new Map(property.units.map((u) => [u.id, u.label]));

  async function save() {
    setStatus(undefined);
    const result = formToAdvancesReceived(values, ids);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setErrors({});
    const next: StatementDraft = { ...draft };
    if (result.advancesReceived === undefined) delete next.advancesReceived;
    else next.advancesReceived = result.advancesReceived;
    try {
      setDraft(await repository.saveStatement(next));
      setStatus({ kind: 'saved' });
    } catch (error) {
      setStatus({ kind: 'error', message: errorMessage(error) });
    }
  }

  if (billed.length === 0) {
    return (
      <p>
        Im Zeitraum gibt es kein Mietverhältnis, das abgerechnet wird.{' '}
        <Link to={`/objekte/${property.id}/mietverhaeltnisse`}>Mietverhältnisse bearbeiten</Link>
      </p>
    );
  }

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <RuleWarning rules={['LR-15']} />
      <fieldset disabled={readOnly} className="bare-fieldset">
        <p>
          Abgezogen werden die vereinbarten Vorauszahlungen (Soll) für die Tage im Zeitraum. Hat ein
          Mieter tatsächlich mehr oder weniger gezahlt, können Sie den erhaltenen Betrag eintragen;
          er ersetzt dann das Soll. Die Vorauszahlungen selbst ändern Sie beim Mietverhältnis.
        </p>
        {billed.map((tenancy) => {
          const summary = summarizeAdvances(tenancy, period);
          const typed = parseEuro(values[tenancy.id] ?? '');
          const hint = typed.ok
            ? receivedAmountHint(
                typed.value,
                summary.scheduled,
                tenancy.advancePayments.map((a) => a.monthly),
              )
            : undefined;
          const range = tenancyRangeInPeriod(tenancy, period);
          const name = tenancy.tenantNames.join(', ');
          return (
            <section key={tenancy.id} className="card" aria-labelledby={`adv-${tenancy.id}`}>
              <h3 id={`adv-${tenancy.id}`}>
                {unitLabel.get(tenancy.unitId) ?? 'Einheit'}: {name}
              </h3>
              {range && (
                <p className="muted">
                  Im Zeitraum: {formatGermanDate(range.start)} – {formatGermanDate(range.end)}
                </p>
              )}
              <p>
                Vorauszahlungen laut Vertrag (Soll):{' '}
                <strong>{formatEuro(summary.scheduled)}</strong>
              </p>
              <details>
                <summary>Monate anzeigen</summary>
                <ul className="plain-list">
                  {summary.months.map((m) => (
                    <li key={m.month}>
                      {monthName(m.month)}: {formatEuro(m.amount)}
                      {m.coveredDays < m.daysInMonth
                        ? ` (${String(m.coveredDays)} von ${String(m.daysInMonth)} Tagen)`
                        : ''}
                    </li>
                  ))}
                </ul>
              </details>
              <TextField
                label={`Tatsächlich erhalten von ${name} in € (optional)`}
                hint="Summe aller Vorauszahlungen, die im ganzen Zeitraum eingegangen sind, nicht der Monatsbetrag. Leer lassen, wenn alles wie vereinbart gezahlt wurde."
                value={values[tenancy.id] ?? ''}
                onChange={(v) => {
                  setStatus(undefined);
                  setValues((old) => ({ ...old, [tenancy.id]: v }));
                }}
                error={errors[tenancy.id]}
                inputMode="decimal"
              />
              {hint && (
                <p className="field-warning" role="status">
                  {hint}
                </p>
              )}
            </section>
          );
        })}
      </fieldset>
      {!readOnly && (
        <p>
          <button type="submit" className="button">
            Zahlungen speichern
          </button>{' '}
          {status?.kind === 'saved' && (
            <span role="status" className="muted">
              Gespeichert.
            </span>
          )}
          {status?.kind === 'error' && (
            <span role="alert" className="error-text">
              {status.message}
            </span>
          )}
        </p>
      )}
    </form>
  );
}
