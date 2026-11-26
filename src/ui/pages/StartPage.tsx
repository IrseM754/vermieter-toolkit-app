import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { addSampleData, hasSampleData, SAMPLE_PROPERTY_ID } from '../../storage/sampleData';
import { useConfirmDialog } from '../components/useConfirmDialog';
import { localToday } from '../forms/statementForm';
import { errorMessage, useLoad, useRepository } from '../repository';
import { WIZARD_STEPS } from '../wizardSteps';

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
      <DemoCard />
    </>
  );
}

/** Demo mode (T-48): try the app with a fake building, next to (never instead of) own data. */
function DemoCard() {
  const repository = useRepository();
  const navigate = useNavigate();
  const [version, setVersion] = useState(0);
  const [confirmRemove, setConfirmRemove, confirmRemoveTrigger] = useConfirmDialog();
  const [error, setError] = useState<string>();
  const loaded = useLoad(() => hasSampleData(repository), `demo/${String(version)}`);
  const year = Number(localToday(new Date()).slice(0, 4)) - 1;

  async function load() {
    setError(undefined);
    try {
      const statementId = await addSampleData(repository, year);
      void navigate(`/abrechnung/${statementId}/${WIZARD_STEPS[0].slug}`);
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  async function remove() {
    setError(undefined);
    try {
      await repository.deleteProperty(SAMPLE_PROPERTY_ID);
      setConfirmRemove(false);
      setVersion((v) => v + 1);
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  if (loaded.state !== 'ready') return null;
  return (
    <section className="card" aria-labelledby="demo-title">
      <h2 id="demo-title">Erst einmal ausprobieren?</h2>
      {!loaded.data ? (
        <>
          <p>
            Laden Sie ein erfundenes Beispielhaus „Musterhaus (Demo)“ mit drei Wohnungen, einem
            Mieterwechsel und einer fertig erfassten Abrechnung. Ihre eigenen Daten bleiben
            unverändert.
          </p>
          <button
            type="button"
            className="button secondary"
            onClick={() => {
              void load();
            }}
          >
            Beispieldaten laden
          </button>
        </>
      ) : (
        <>
          <p>Die Beispieldaten sind geladen.</p>
          <p>
            <Link to="/abrechnungen">Zur Beispiel-Abrechnung (unter „Abrechnungen“)</Link>
          </p>
          {!confirmRemove ? (
            <button
              ref={confirmRemoveTrigger}
              type="button"
              className="button secondary"
              onClick={() => {
                setConfirmRemove(true);
              }}
            >
              Beispieldaten entfernen …
            </button>
          ) : (
            <div role="alertdialog" aria-labelledby="demo-remove-question">
              <p id="demo-remove-question">
                Das Beispielhaus mit allen Mietverhältnissen und Abrechnungen entfernen? Ihre
                eigenen Daten bleiben erhalten.
              </p>
              <button
                type="button"
                className="button danger"
                onClick={() => {
                  void remove();
                }}
              >
                Beispieldaten entfernen
              </button>{' '}
              <button
                type="button"
                autoFocus
                className="button secondary"
                onClick={() => {
                  setConfirmRemove(false);
                }}
              >
                Behalten
              </button>
            </div>
          )}
        </>
      )}
      {error && (
        <p role="alert" className="error-text">
          {error}
        </p>
      )}
    </section>
  );
}
