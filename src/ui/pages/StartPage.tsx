import { Link } from 'react-router-dom';

export function StartPage() {
  return (
    <>
      <h1>Nebenkostenabrechnung leicht gemacht</h1>
      <section className="card">
        <p>
          Erstellen Sie Schritt für Schritt eine nachvollziehbare Betriebskostenabrechnung für Ihre
          Mieter. Alle Daten bleiben auf diesem Gerät.
        </p>
        <Link className="button" to="/abrechnung/neu">
          Neue Abrechnung beginnen
        </Link>
      </section>
    </>
  );
}
