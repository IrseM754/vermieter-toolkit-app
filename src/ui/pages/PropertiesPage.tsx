import { Link } from 'react-router-dom';
import { formatAreaM2 } from '../../core/area';
import { useLoad, useRepository } from '../repository';

export function PropertiesPage() {
  const repository = useRepository();
  const properties = useLoad(() => repository.listProperties(), 'properties');

  return (
    <>
      <h1>Objekte</h1>
      <p>
        <Link className="button" to="/objekte/neu">
          Neues Objekt anlegen
        </Link>
      </p>
      {properties.state === 'loading' && <p>Wird geladen …</p>}
      {properties.state === 'error' && (
        <p role="alert" className="error-text">
          {properties.message}
        </p>
      )}
      {properties.state === 'ready' && properties.data.length === 0 && (
        <p className="card">
          Noch kein Objekt angelegt. Legen Sie zuerst das Haus oder die Wohnung an, für die Sie
          abrechnen möchten.
        </p>
      )}
      {properties.state === 'ready' && properties.data.length > 0 && (
        <ul className="plain-list">
          {properties.data.map((p) => {
            const totalArea = p.units.reduce((sum, u) => sum + u.areaCentiM2, 0);
            return (
              <li key={p.id} className="card">
                <h2>
                  <Link to={`/objekte/${p.id}`}>{p.name}</Link>
                </h2>
                <p>
                  {p.street}, {p.zip} {p.city}
                </p>
                <p className="muted">
                  {p.units.length} {p.units.length === 1 ? 'Einheit' : 'Einheiten'},{' '}
                  {formatAreaM2(totalArea)} Wohnfläche
                </p>
                <p>
                  <Link to={`/objekte/${p.id}/mietverhaeltnisse`}>Mietverhältnisse ({p.name})</Link>
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
