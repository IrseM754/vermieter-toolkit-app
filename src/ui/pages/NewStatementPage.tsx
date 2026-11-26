import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { Property } from '../../core/domain';
import { SelectField } from '../components/fields';
import { TextField } from '../components/TextField';
import type { FormErrors } from '../forms/propertyForm';
import {
  formToNewStatement,
  localToday,
  newStatementDefaults,
  type NewStatementValues,
} from '../forms/statementForm';
import { errorMessage, useLoad, useRepository } from '../repository';
import { WIZARD_STEPS } from '../wizardSteps';

export function NewStatementPage() {
  const repository = useRepository();
  const properties = useLoad(() => repository.listProperties(), 'properties');

  if (properties.state === 'loading') return <p>Wird geladen …</p>;
  if (properties.state === 'error') {
    return (
      <p role="alert" className="error-text">
        {properties.message}
      </p>
    );
  }
  if (properties.data.length === 0) {
    return (
      <>
        <h1>Neue Abrechnung</h1>
        <p className="card">
          Legen Sie zuerst das Objekt an, für das Sie abrechnen möchten.{' '}
          <Link to="/objekte/neu">Objekt anlegen</Link>
        </p>
      </>
    );
  }
  return <NewStatementForm properties={properties.data} />;
}

function NewStatementForm({ properties }: { properties: Property[] }) {
  const repository = useRepository();
  const navigate = useNavigate();
  const [values, setValues] = useState<NewStatementValues>(() =>
    newStatementDefaults(localToday(new Date()), properties[0]?.id ?? ''),
  );
  const [errors, setErrors] = useState<FormErrors>({});
  const [saveError, setSaveError] = useState<string>();
  const [statementId] = useState(() => crypto.randomUUID());

  const set = (field: keyof NewStatementValues) => (value: string) => {
    setValues((v) => ({ ...v, [field]: value }));
  };

  async function create() {
    setSaveError(undefined);
    const result = formToNewStatement(values, statementId);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setErrors({});
    try {
      await repository.saveStatement(result.draft);
      void navigate(`/abrechnung/${statementId}/${WIZARD_STEPS[0].slug}`);
    } catch (error) {
      setSaveError(errorMessage(error));
    }
  }

  return (
    <>
      <h1>Neue Abrechnung</h1>
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void create();
        }}
      >
        {(Object.keys(errors).length > 0 || saveError) && (
          <div role="alert" className="error-box">
            {saveError ?? 'Bitte die markierten Felder prüfen.'}
          </div>
        )}
        <fieldset className="card">
          <legend>Für welches Objekt und welchen Zeitraum?</legend>
          <SelectField
            label="Objekt"
            value={values.propertyId}
            onChange={set('propertyId')}
            options={properties.map((p) => ({ value: p.id, label: p.name }))}
            error={errors.propertyId}
          />
          <div className="field-row">
            <TextField
              label="Abrechnungszeitraum von"
              hint="TT.MM.JJJJ"
              value={values.start}
              onChange={set('start')}
              error={errors.start}
            />
            <TextField
              label="Abrechnungszeitraum bis"
              hint="TT.MM.JJJJ"
              value={values.end}
              onChange={set('end')}
              error={errors.end}
            />
          </div>
          <p className="field-hint">
            Meist das Kalenderjahr. Er muss zu dem Zeitraum passen, der im Mietvertrag vereinbart
            ist.
          </p>
        </fieldset>
        <div className="step-nav">
          <Link className="button secondary" to="/abrechnungen">
            Abbrechen
          </Link>
          <button type="submit" className="button">
            Abrechnung anlegen
          </button>
        </div>
      </form>
    </>
  );
}
