import { Link } from 'react-router-dom';
import { formatGermanDate } from '../../core/dates';
import { statementDeadline } from '../../core/validation';
import { WIZARD_STEPS } from '../wizardSteps';
import { useLoad, useRepository } from '../repository';

export function StatementsPage() {
  const repository = useRepository();
  const data = useLoad(async () => {
    const properties = await repository.listProperties();
    return Promise.all(
      properties.map(async (property) => ({
        property,
        statements: await repository.listStatements(property.id),
      })),
    );
  }, 'statements');

  return (
    <>
      <h1>Abrechnungen</h1>
      <p>
        <Link className="button" to="/abrechnung/neu">
          Neue Abrechnung beginnen
        </Link>
      </p>
      {data.state === 'loading' && <p>Wird geladen …</p>}
      {data.state === 'error' && (
        <p role="alert" className="error-text">
          {data.message}
        </p>
      )}
      {data.state === 'ready' && data.data.every((d) => d.statements.length === 0) && (
        <p className="card">Noch keine Abrechnung angelegt.</p>
      )}
      {data.state === 'ready' &&
        data.data
          .filter((d) => d.statements.length > 0)
          .map(({ property, statements }) => (
            <section key={property.id} className="card" aria-labelledby={`st-${property.id}`}>
              <h2 id={`st-${property.id}`}>{property.name}</h2>
              <ul className="plain-list">
                {statements.map((s) => (
                  <li key={s.id}>
                    <Link to={`/abrechnung/${s.id}/${WIZARD_STEPS[0].slug}`}>{s.title}</Link>{' '}
                    <span className="muted">
                      {s.status === 'final'
                        ? 'abgeschlossen'
                        : `Entwurf, Frist ${formatGermanDate(statementDeadline(s.period))}`}{' '}
                      · {s.costItems.length}{' '}
                      {s.costItems.length === 1 ? 'Kostenposition' : 'Kostenpositionen'}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
    </>
  );
}
