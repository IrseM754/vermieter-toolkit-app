import { Link } from 'react-router-dom';
import { daysInclusive, formatGermanDate } from '../../core/dates';
import type { CostItem, Property } from '../../core/domain';
import {
  BETRKV_CATEGORIES,
  NON_ALLOCATABLE_CATEGORIES,
  OBJECTION_PERIOD_MONTHS,
} from '../../core/legal/constants';
import { describeLineBasis } from '../../core/lineBasis';
import { formatEuro } from '../../core/money';
import { computeStatement, type TenancyStatement } from '../../core/statement';
import type { StatementDraft } from '../../storage/schema';
import { advancesLabel, householdServicesTotal, outcomeText } from '../../core/resultTexts';
import { validateStatement } from '../../core/validation';
import { RuleTag, RuleWarning } from '../components/RuleWarning';
import { issueLink } from '../forms/reviewModel';
import { localToday } from '../forms/statementForm';
import { useLoad, useRepository } from '../repository';

const CATEGORY_LABELS: Record<string, string> = Object.fromEntries(
  [...BETRKV_CATEGORIES, ...NON_ALLOCATABLE_CATEGORIES].map((c) => [c.key, c.label]),
);

/** Wizard step 7 (T-46): result per tenant with "Rechenweg anzeigen" per line. */
export function ResultStep({ draft, property }: { draft: StatementDraft; property: Property }) {
  const repository = useRepository();
  const data = useLoad(async () => {
    const input = await repository.loadStatementInput(draft.id);
    return { input, result: computeStatement(input) };
  }, `result/${draft.id}`);

  if (data.state === 'loading') return <p>Wird berechnet …</p>;
  if (data.state === 'error') {
    return (
      <p role="alert" className="error-text">
        {data.message}
      </p>
    );
  }
  const { input, result } = data.data;
  if (!result.ok) {
    // Name the blocking problems here (T-49.18), with the same texts and links as the Prüfung step.
    const errors = validateStatement(input, { today: localToday(new Date()) }).filter(
      (issue) => issue.severity === 'error',
    );
    return (
      <div role="alert" className="error-box">
        <p>Die Abrechnung kann noch nicht berechnet werden.</p>
        {errors.length > 0 && (
          <ul>
            {errors.map((issue, index) => {
              const link = issueLink(issue, draft);
              return (
                <li key={`${issue.code}-${String(index)}`}>
                  {issue.message}
                  {link && (
                    <>
                      {' '}
                      <Link to={link.to}>{link.label}</Link>
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        <p>
          <Link to={`/abrechnung/${draft.id}/pruefung`}>Zur Prüfung</Link>
        </p>
      </div>
    );
  }
  const items = new Map(draft.costItems.map((c) => [c.id, c]));
  const unitLabel = new Map(property.units.map((u) => [u.id, u.label]));
  const unitOrder = (unitId: string) => property.units.findIndex((u) => u.id === unitId);

  return (
    <>
      <RuleWarning rules={result.rulesUsed} />
      {result.tenancies.length === 0 && <p>Im Zeitraum wird kein Mieter abgerechnet.</p>}
      {[...result.tenancies]
        .sort(
          (a, b) =>
            unitOrder(a.tenancy.unitId) - unitOrder(b.tenancy.unitId) ||
            (a.range.start < b.range.start ? -1 : a.range.start > b.range.start ? 1 : 0),
        )
        .map((statement) => (
          <TenancyResult
            key={statement.tenancy.id}
            statement={statement}
            unit={unitLabel.get(statement.tenancy.unitId) ?? 'Einheit'}
            items={items}
            periodDays={daysInclusive(result.period)}
          />
        ))}
      <p className="card" role="note">
        Einwendungen gegen die Abrechnung können die Mieter bis zum Ablauf des{' '}
        {String(OBJECTION_PERIOD_MONTHS)}. Monats nach Zugang der Abrechnung erheben.{' '}
        <RuleTag rules={['LR-13']} />
      </p>
      <section className="card" aria-labelledby="landlord-share">
        <h3 id="landlord-share">Ihr Anteil als Vermieter</h3>
        <p>
          <strong>{formatEuro(result.landlordTotal)}</strong> tragen Sie selbst (Leerstand,
          Eigennutzung, nicht umlegbare oder nicht vereinbarte Kosten).
        </p>
      </section>
    </>
  );
}

function TenancyResult({
  statement,
  unit,
  items,
  periodDays,
}: {
  statement: TenancyStatement;
  unit: string;
  items: ReadonlyMap<string, CostItem>;
  periodDays: number;
}) {
  const id = `result-${statement.tenancy.id}`;
  const labour = householdServicesTotal(statement);
  return (
    <section className="card" aria-labelledby={id}>
      <h3 id={id}>
        {unit}: {statement.tenancy.tenantNames.join(', ')}
      </h3>
      <p className="muted">
        {formatGermanDate(statement.range.start)} – {formatGermanDate(statement.range.end)} (
        {statement.daysInPeriod} Tage)
      </p>
      <table className="data-table">
        <caption className="visually-hidden">Kostenanteile</caption>
        <thead>
          <tr>
            <th scope="col">Kosten</th>
            <th scope="col">Gesamt</th>
            <th scope="col">Anteil Mieter</th>
          </tr>
        </thead>
        <tbody>
          {statement.lines.map((line) => {
            const item = items.get(line.costItemId);
            const basis = item ? describeLineBasis(line, item, periodDays) : undefined;
            return (
              <tr key={line.costItemId}>
                <td>
                  {line.label}
                  <span className="muted">
                    {' '}
                    ({CATEGORY_LABELS[line.category] ?? line.category})
                  </span>
                  {basis && (
                    <details>
                      <summary>Rechenweg anzeigen</summary>
                      <dl className="basis">
                        <dt>Schlüssel</dt>
                        <dd>{basis.keyLabel}</dd>
                        <dt>Anteil am Schlüssel</dt>
                        <dd>{basis.tenancyPart}</dd>
                        {basis.total !== '' && (
                          <>
                            <dt>Gesamt</dt>
                            <dd>{basis.total}</dd>
                          </>
                        )}
                        <dt>Rechnung</dt>
                        <dd>{basis.calculation}</dd>
                      </dl>
                    </details>
                  )}
                </td>
                <td className="amount">{formatEuro(line.itemTotal)}</td>
                <td className="amount">{formatEuro(line.share)}</td>
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row" colSpan={2}>
              Summe Kosten Mieter
            </th>
            <td className="amount">{formatEuro(statement.totalShare)}</td>
          </tr>
          <tr>
            <th scope="row" colSpan={2}>
              {advancesLabel(statement)}
            </th>
            <td className="amount">{formatEuro(statement.advances.credited)}</td>
          </tr>
          <tr className="result-row">
            <th scope="row" colSpan={2}>
              Ergebnis
            </th>
            <td className="amount">{outcomeText(statement)}</td>
          </tr>
        </tfoot>
      </table>
      {statement.excludedByLease.length > 0 && (
        <p className="muted">
          Nicht berechnet, weil der Mietvertrag diese Kosten nicht vorsieht:{' '}
          {statement.excludedByLease.map((e) => `${e.label} (${formatEuro(e.share)})`).join(', ')}.
          Diese Anteile tragen Sie.
        </p>
      )}
      {labour !== undefined && (
        <p className="muted">
          Davon Arbeitskosten haushaltsnaher Dienstleistungen (§ 35a EStG): {formatEuro(labour)}
        </p>
      )}
    </section>
  );
}
