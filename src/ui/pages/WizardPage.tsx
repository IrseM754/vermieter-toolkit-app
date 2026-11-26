import { withReturn } from '../returnPath';
import { correctionCopy } from '../forms/statementForm';
import { useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { formatAreaM2 } from '../../core/area';
import { useConfirmDialog } from '../components/useConfirmDialog';
import { tenancyRangeInPeriod } from '../../core/advances';
import { formatGermanDate } from '../../core/dates';
import { BETRKV_CATEGORIES, NON_ALLOCATABLE_CATEGORIES } from '../../core/legal/constants';
import { KEY_LABELS } from '../../core/lineBasis';
import { formatEuro, sumCents } from '../../core/money';
import type { Property, Tenancy } from '../../core/domain';
import type { StatementDraft } from '../../storage/schema';
import { isHeatingCategory, isHeatingItem } from '../forms/heatingForm';
import { RuleTag, RuleWarning } from '../components/RuleWarning';
import { statementDeadline } from '../../core/validation';
import { errorMessage, useLoad, useRepository } from '../repository';
import { AdvancesStep } from './AdvancesStep';
import { CopyLastYearCosts } from './CopyLastYearCosts';
import { PdfStep } from './PdfStep';
import { ResultStep } from './ResultStep';
import { ReviewStep } from './ReviewStep';
import { stepIndex, WIZARD_STEPS } from '../wizardSteps';

export interface WizardData {
  draft: StatementDraft;
  property: Property;
  tenancies: Tenancy[];
}

export function WizardPage() {
  const { statementId = '', step } = useParams();
  const repository = useRepository();
  const index = stepIndex(step);
  // Bumped after finalising, so the whole page (deadline line, delete/correct section) reloads.
  const [version, setVersion] = useState(0);
  const data = useLoad(
    (): Promise<WizardData> => repository.loadStatementContext(statementId),
    `${statementId}/${step ?? ''}/${String(version)}`,
  );

  const base = `/abrechnung/${statementId}`;
  if (index < 0) return <Navigate to={`${base}/${WIZARD_STEPS[0].slug}`} replace />;
  if (data.state === 'loading') return <p>Wird geladen …</p>;
  if (data.state === 'error') {
    return (
      <>
        <h1>Abrechnung</h1>
        <p role="alert" className="error-text">
          {data.message}
        </p>
        <Link to="/abrechnungen">Zur Übersicht der Abrechnungen</Link>
      </>
    );
  }
  const current = WIZARD_STEPS[index] ?? WIZARD_STEPS[0];
  const previous = WIZARD_STEPS[index - 1];
  const next = WIZARD_STEPS[index + 1];

  return (
    <>
      <p>
        <Link to="/abrechnungen">Abrechnungen</Link> › {data.data.property.name}
      </p>
      <h1>{data.data.draft.title}</h1>
      {data.data.draft.status === 'final' && (
        <p className="card" role="note">
          Diese Abrechnung ist abgeschlossen und kann nicht mehr geändert werden.
        </p>
      )}
      {data.data.draft.status !== 'final' && (
        <p>
          <strong>Frist:</strong> Die Abrechnung muss den Mietern spätestens am{' '}
          {formatGermanDate(statementDeadline(data.data.draft.period))} zugegangen sein.{' '}
          <RuleTag rules={['LR-03', 'LR-14']} />
        </p>
      )}
      <nav aria-label="Schritte der Abrechnung">
        <ol className="steps">
          {WIZARD_STEPS.map((s, i) => (
            <li key={s.slug}>
              <Link
                to={`${base}/${s.slug}`}
                {...(i === index ? { 'aria-current': 'step' as const } : {})}
              >
                {s.title}
              </Link>
            </li>
          ))}
        </ol>
      </nav>
      <section className="card" aria-labelledby="step-title">
        <h2 id="step-title">
          Schritt {index + 1} von {WIZARD_STEPS.length}: {current.title}
        </h2>
        <StepContent
          slug={current.slug}
          data={data.data}
          onFinalized={() => {
            setVersion((v) => v + 1);
          }}
        />
      </section>
      <div className="step-nav">
        {previous ? (
          <Link className="button secondary" to={`${base}/${previous.slug}`}>
            Zurück
          </Link>
        ) : (
          <span />
        )}
        {next ? (
          <Link className="button" to={`${base}/${next.slug}`}>
            Weiter
          </Link>
        ) : null}
      </div>
      {data.data.draft.status === 'final' ? (
        <CorrectionCopy draft={data.data.draft} />
      ) : (
        <DeleteDraft draft={data.data.draft} />
      )}
    </>
  );
}

/** Correct a final statement as a new draft (T-45b); the final one stays as it was sent. */
function CorrectionCopy({ draft }: { draft: WizardData['draft'] }) {
  const repository = useRepository();
  const navigate = useNavigate();
  const [error, setError] = useState<string>();
  async function copy() {
    try {
      const saved = await repository.saveStatement(correctionCopy(draft, crypto.randomUUID()));
      void navigate(`/abrechnung/${saved.id}/objekt`);
    } catch (e) {
      setError(errorMessage(e));
    }
  }
  return (
    <section className="card" aria-labelledby="correction-title">
      <h2 id="correction-title">Fehler entdeckt?</h2>
      <p>
        Eine abgeschlossene Abrechnung bleibt so, wie sie verschickt wurde. Für eine Korrektur legen
        Sie eine Kopie als neuen Entwurf an. Die Kopie verwendet die aktuellen Angaben zu Objekt und
        Mietverhältnissen.
      </p>
      <button
        type="button"
        className="button secondary"
        onClick={() => {
          void copy();
        }}
      >
        Als Kopie neu bearbeiten
      </button>
      {error && (
        <p role="alert" className="error-text">
          {error}
        </p>
      )}
    </section>
  );
}

/** Delete a draft (T-49.15); final statements cannot be deleted. */
function DeleteDraft({ draft }: { draft: WizardData['draft'] }) {
  const repository = useRepository();
  const navigate = useNavigate();
  const [confirm, setConfirm, confirmTrigger] = useConfirmDialog();
  const [error, setError] = useState<string>();
  async function remove() {
    try {
      await repository.deleteStatement(draft.id);
      void navigate('/abrechnungen');
    } catch (e) {
      setError(errorMessage(e));
    }
  }
  return (
    <section className="card danger-zone" aria-labelledby="delete-draft-title">
      <h2 id="delete-draft-title">Entwurf löschen</h2>
      {!confirm ? (
        <button
          ref={confirmTrigger}
          type="button"
          className="button secondary"
          onClick={() => {
            setConfirm(true);
          }}
        >
          Entwurf löschen …
        </button>
      ) : (
        <div role="alertdialog" aria-labelledby="delete-draft-question">
          <p id="delete-draft-question">
            „{draft.title}“ mit allen Kosten und Zahlungen löschen? Objekt und Mietverhältnisse
            bleiben erhalten. Das kann nicht rückgängig gemacht werden.
          </p>
          <button
            type="button"
            className="button danger"
            onClick={() => {
              void remove();
            }}
          >
            Endgültig löschen
          </button>{' '}
          <button
            type="button"
            autoFocus
            className="button secondary"
            onClick={() => {
              setConfirm(false);
            }}
          >
            Nicht löschen
          </button>
        </div>
      )}
      {error && (
        <p role="alert" className="error-text">
          {error}
        </p>
      )}
    </section>
  );
}

function StepContent({
  slug,
  data,
  onFinalized,
}: {
  slug: string;
  data: WizardData;
  onFinalized: () => void;
}) {
  switch (slug) {
    case 'objekt':
      return <PropertyStep data={data} />;
    case 'mietverhaeltnisse':
      return <TenanciesStep data={data} />;
    case 'kosten':
      return <CostsStep data={data} onChanged={onFinalized} />;
    case 'heizkosten':
      return <HeatingStep data={data} />;
    case 'ergebnis':
      return <ResultStep draft={data.draft} property={data.property} />;
    case 'pruefung':
      return <ReviewStep draft={data.draft} onFinalized={onFinalized} />;
    case 'vorauszahlungen':
      return (
        <AdvancesStep draft={data.draft} property={data.property} tenancies={data.tenancies} />
      );
    case 'pdf':
      return <PdfStep draft={data.draft} property={data.property} />;
    default:
      return <p>Dieser Schritt wird gerade gebaut.</p>;
  }
}

function PropertyStep({ data }: { data: WizardData }) {
  const { property } = data;
  return (
    <>
      <p>
        {property.name}, {property.street}, {property.zip} {property.city}
      </p>
      <table className="data-table">
        <caption>Einheiten</caption>
        <thead>
          <tr>
            <th scope="col">Einheit</th>
            <th scope="col">Wohnfläche</th>
            <th scope="col">MEA</th>
          </tr>
        </thead>
        <tbody>
          {property.units.map((u) => (
            <tr key={u.id}>
              <td>{u.label}</td>
              <td>{formatAreaM2(u.areaCentiM2)}</td>
              <td>{u.mea ?? '–'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        Stimmen die Angaben?{' '}
        <Link to={withReturn(`/objekte/${property.id}`, `/abrechnung/${data.draft.id}/objekt`)}>
          Objekt bearbeiten
        </Link>
      </p>
    </>
  );
}

function TenanciesStep({ data }: { data: WizardData }) {
  const { property, tenancies, draft } = data;
  const period = draft.period;
  const inPeriod = tenancies.filter((t) => tenancyRangeInPeriod(t, period) !== null);
  return (
    <>
      <p>
        Mietverhältnisse im Zeitraum {formatGermanDate(period.start)} –{' '}
        {formatGermanDate(period.end)}. Zeiten ohne Mietverhältnis gelten als Leerstand. Bei
        Verteilung nach Wohnfläche, Einheiten oder Miteigentumsanteilen tragen Sie den Anteil für
        den Leerstand selbst; bei Verteilung nach Personen zählt eine leere Wohnung mit 0 Personen
        (siehe Hinweise in der Prüfung).
      </p>
      <RuleWarning rules={['LR-11']} />
      <table className="data-table">
        <caption>Mietverhältnisse im Zeitraum</caption>
        <thead>
          <tr>
            <th scope="col">Einheit</th>
            <th scope="col">Mieter</th>
            <th scope="col">Im Zeitraum</th>
          </tr>
        </thead>
        <tbody>
          {property.units.map((unit) => {
            const rows = inPeriod.filter((t) => t.unitId === unit.id);
            if (rows.length === 0) {
              return (
                <tr key={unit.id}>
                  <td>{unit.label}</td>
                  <td colSpan={2} className="muted">
                    Leerstand im ganzen Zeitraum
                  </td>
                </tr>
              );
            }
            return rows.map((t) => {
              const range = tenancyRangeInPeriod(t, period);
              return (
                <tr key={t.id}>
                  <td>{unit.label}</td>
                  <td>
                    {t.tenantNames.join(', ')}
                    {t.ownUse === true ? ' (Eigennutzung)' : ''}
                  </td>
                  <td>
                    {range
                      ? `${formatGermanDate(range.start)} – ${formatGermanDate(range.end)}`
                      : ''}
                  </td>
                </tr>
              );
            });
          })}
        </tbody>
      </table>
      <p>
        <Link
          to={withReturn(
            `/objekte/${property.id}/mietverhaeltnisse`,
            `/abrechnung/${draft.id}/mietverhaeltnisse`,
          )}
        >
          Mietverhältnisse bearbeiten
        </Link>
      </p>
    </>
  );
}

const CATEGORY_LABELS: Record<string, string> = Object.fromEntries(
  [...BETRKV_CATEGORIES, ...NON_ALLOCATABLE_CATEGORIES].map((c) => [c.key, c.label]),
);

function CostsStep({ data, onChanged }: { data: WizardData; onChanged: () => void }) {
  const { draft } = data;
  const items = draft.costItems.filter((item) => !isHeatingCategory(item.category));
  const base = `/abrechnung/${draft.id}/kosten`;
  return (
    <>
      <p>
        Erfassen Sie jede Rechnung oder jeden Bescheid für das ganze Haus als eigene Position. Heiz-
        und Warmwasserkosten aus einer Heizkostenabrechnung (z. B. ista, Techem) erfassen Sie im
        nächsten Schritt.
      </p>
      {items.length === 0 ? (
        <p className="muted">Noch keine Kostenposition erfasst.</p>
      ) : (
        <table className="data-table">
          <caption>Kostenpositionen</caption>
          <thead>
            <tr>
              <th scope="col">Bezeichnung</th>
              <th scope="col">Kostenart</th>
              <th scope="col">Schlüssel</th>
              <th scope="col">Betrag</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.id}>
                <td>
                  <Link to={`${base}/${item.id}`}>{item.label}</Link>
                  {!item.agreedInLease && <span className="muted"> (nicht vereinbart)</span>}
                </td>
                <td>{CATEGORY_LABELS[item.category] ?? item.category}</td>
                <td>{KEY_LABELS[item.key.type]}</td>
                <td className="amount">{formatEuro(item.amount)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row" colSpan={3}>
                Summe
              </th>
              <td className="amount">{formatEuro(sumCents(items.map((i) => i.amount)))}</td>
            </tr>
          </tfoot>
        </table>
      )}
      {draft.status !== 'final' && draft.costItems.length === 0 && (
        <CopyLastYearCosts draft={draft} onCopied={onChanged} />
      )}
      {draft.status !== 'final' && (
        <p>
          <Link className="button" to={`${base}/neu`}>
            Kostenposition hinzufügen
          </Link>
        </p>
      )}
    </>
  );
}

function HeatingStep({ data }: { data: WizardData }) {
  const { draft } = data;
  const items = draft.costItems.filter((item) => isHeatingCategory(item.category));
  const base = `/abrechnung/${draft.id}`;
  return (
    <>
      <p>
        Haben Sie eine Heizkostenabrechnung von einem Dienstleister (z. B. ista, Techem, Brunata),
        übernehmen Sie daraus den Betrag je Mieter. Ohne Dienstleister teilen Sie die Kosten selbst
        nach Verbrauch und Wohnfläche auf.
      </p>
      {items.length === 0 ? (
        <p className="muted">Noch keine Heiz- oder Warmwasserkosten erfasst.</p>
      ) : (
        <table className="data-table">
          <caption>Heiz- und Warmwasserkosten</caption>
          <thead>
            <tr>
              <th scope="col">Bezeichnung</th>
              <th scope="col">Verteilung</th>
              <th scope="col">Betrag</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.id}>
                <td>
                  <Link
                    to={
                      isHeatingItem(item)
                        ? `${base}/heizkosten/${item.id}`
                        : `${base}/kosten/${item.id}`
                    }
                  >
                    {item.label}
                  </Link>
                </td>
                <td>
                  {item.key.type === 'heatingSplit'
                    ? `${String(item.key.consumptionPercent)} % Verbrauch, Rest Wohnfläche`
                    : item.key.type === 'consumptionByParty' &&
                        item.key.consumptionPercent !== undefined
                      ? `${String(item.key.consumptionPercent)} % Verbrauch je Mieter (Zwischenablesung), Rest Wohnfläche`
                      : KEY_LABELS[item.key.type]}
                </td>
                <td className="amount">{formatEuro(item.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {draft.status !== 'final' && (
        <p>
          <Link className="button" to={`${base}/heizkosten/neu`}>
            Heizkosten erfassen
          </Link>
        </p>
      )}
    </>
  );
}
