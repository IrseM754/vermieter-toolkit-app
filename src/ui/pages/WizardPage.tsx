import { Link, Navigate, useParams } from 'react-router-dom';
import { formatAreaM2 } from '../../core/area';
import { tenancyRangeInPeriod } from '../../core/advances';
import { formatGermanDate } from '../../core/dates';
import type { Property, Tenancy } from '../../core/domain';
import type { StatementDraft } from '../../storage/schema';
import { useLoad, useRepository } from '../repository';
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
  const data = useLoad(
    async (): Promise<WizardData> => {
      const draft = await repository.getStatement(statementId);
      return {
        draft,
        property: await repository.getProperty(draft.propertyId),
        tenancies: await repository.listTenancies(draft.propertyId),
      };
    },
    `${statementId}/${step ?? ''}`,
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
        <StepContent slug={current.slug} data={data.data} />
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
    </>
  );
}

function StepContent({ slug, data }: { slug: string; data: WizardData }) {
  switch (slug) {
    case 'objekt':
      return <PropertyStep data={data} />;
    case 'mietverhaeltnisse':
      return <TenanciesStep data={data} />;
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
        Stimmen die Angaben? <Link to={`/objekte/${property.id}`}>Objekt bearbeiten</Link>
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
        {formatGermanDate(period.end)}. Zeiten ohne Mietverhältnis gelten als Leerstand; diese
        Kosten tragen Sie selbst.
      </p>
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
        <Link to={`/objekte/${property.id}/mietverhaeltnisse`}>Mietverhältnisse bearbeiten</Link>
      </p>
    </>
  );
}
