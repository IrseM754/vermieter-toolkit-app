import { Link, Navigate, useParams } from 'react-router-dom';
import { stepIndex, WIZARD_STEPS } from '../wizardSteps';

export function WizardPage() {
  const { step } = useParams();
  const index = stepIndex(step);
  const first = WIZARD_STEPS[0];
  if (index < 0) return <Navigate to={`/abrechnung/neu/${first.slug}`} replace />;
  const current = WIZARD_STEPS[index] ?? first;
  const previous = WIZARD_STEPS[index - 1];
  const next = WIZARD_STEPS[index + 1];

  return (
    <>
      <h1>Neue Abrechnung</h1>
      <nav aria-label="Schritte der Abrechnung">
        <ol className="steps">
          {WIZARD_STEPS.map((s, i) => (
            <li key={s.slug}>
              <Link
                to={`/abrechnung/neu/${s.slug}`}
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
        <p>Dieser Schritt wird gerade gebaut.</p>
      </section>
      <div className="step-nav">
        {previous ? (
          <Link className="button secondary" to={`/abrechnung/neu/${previous.slug}`}>
            Zurück
          </Link>
        ) : (
          <span />
        )}
        {next ? (
          <Link className="button" to={`/abrechnung/neu/${next.slug}`}>
            Weiter
          </Link>
        ) : null}
      </div>
    </>
  );
}
