import { Link, useParams } from 'react-router-dom';
import { formatGermanDate } from '../../core/dates';
import type { Tenancy } from '../../core/domain';
import { useLoad, useRepository } from '../repository';
import { useReturnPath, withReturn } from '../returnPath';

function periodText(t: Tenancy): string {
  return t.end === null
    ? `seit ${formatGermanDate(t.start)}`
    : `${formatGermanDate(t.start)} – ${formatGermanDate(t.end)}`;
}

export function TenanciesPage() {
  const { propertyId = '' } = useParams();
  const repository = useRepository();
  const returnPath = useReturnPath();
  const data = useLoad(
    async () => ({
      property: await repository.getProperty(propertyId),
      tenancies: await repository.listTenancies(propertyId),
    }),
    propertyId,
  );

  if (data.state === 'loading') return <p>Wird geladen …</p>;
  if (data.state === 'error') {
    return (
      <>
        <h1>Mietverhältnisse</h1>
        <p role="alert" className="error-text">
          {data.message}
        </p>
        <Link to="/objekte">Zurück zu den Objekten</Link>
      </>
    );
  }
  const { property, tenancies } = data.data;
  const base = `/objekte/${property.id}/mietverhaeltnisse`;

  return (
    <>
      <p>
        <Link to="/objekte">Objekte</Link> ›{' '}
        <Link to={`/objekte/${property.id}`}>{property.name}</Link>
      </p>
      <h1>Mietverhältnisse – {property.name}</h1>
      {returnPath && (
        <p>
          <Link to={returnPath}>Zurück zur Abrechnung</Link>
        </p>
      )}
      <p>
        <Link className="button" to={withReturn(`${base}/neu`, returnPath)}>
          Neues Mietverhältnis
        </Link>
      </p>
      {property.units.map((unit) => {
        const inUnit = tenancies.filter((t) => t.unitId === unit.id);
        return (
          <section key={unit.id} className="card" aria-labelledby={`unit-${unit.id}`}>
            <h2 id={`unit-${unit.id}`}>{unit.label}</h2>
            {inUnit.length === 0 ? (
              <p className="muted">Kein Mietverhältnis erfasst (gilt als Leerstand).</p>
            ) : (
              <ul className="plain-list">
                {inUnit.map((t) => (
                  <li key={t.id}>
                    <Link to={withReturn(`${base}/${t.id}`, returnPath)}>
                      {t.tenantNames.join(', ')}
                    </Link>{' '}
                    <span className="muted">
                      {periodText(t)}
                      {t.ownUse === true ? ' · Eigennutzung' : ''}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </>
  );
}
