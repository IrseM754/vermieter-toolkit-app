import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { TextField } from '../components/TextField';
import { useConfirmDialog } from '../components/useConfirmDialog';
import { FormErrorSummary } from '../components/FormErrorSummary';
import {
  emptyUnit,
  formToProperty,
  newPropertyForm,
  propertyToForm,
  type FormErrors,
  type PropertyFormValues,
  type UnitFormValues,
} from '../forms/propertyForm';
import { errorMessage, useLoad, useRepository } from '../repository';
import { useReturnPath } from '../returnPath';

const newId = () => crypto.randomUUID();

export function PropertyEditPage() {
  const { propertyId } = useParams();
  const repository = useRepository();
  const isNew = propertyId === undefined;
  // The id of a new property is created once here, so saving twice never creates two objects.
  const loaded = useLoad(
    async () =>
      isNew
        ? { id: newId(), form: newPropertyForm(newId()) }
        : { id: propertyId, form: propertyToForm(await repository.getProperty(propertyId)) },
    propertyId ?? 'new',
  );

  if (loaded.state === 'loading') return <p>Wird geladen …</p>;
  if (loaded.state === 'error') {
    return (
      <>
        <h1>Objekt</h1>
        <p role="alert" className="error-text">
          {loaded.message}
        </p>
        <Link to="/objekte">Zurück zur Übersicht</Link>
      </>
    );
  }
  return (
    <PropertyForm
      key={propertyId ?? 'new'}
      initial={loaded.data.form}
      propertyId={loaded.data.id}
      isNew={isNew}
    />
  );
}

function PropertyForm({
  initial,
  propertyId,
  isNew,
}: {
  initial: PropertyFormValues;
  propertyId: string;
  isNew: boolean;
}) {
  const repository = useRepository();
  const navigate = useNavigate();
  const returnPath = useReturnPath();
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<FormErrors>({});
  const [saveError, setSaveError] = useState<string>();
  const [confirmDelete, setConfirmDelete, confirmDeleteTrigger] = useConfirmDialog();

  const set = (field: Exclude<keyof PropertyFormValues, 'units'>) => (value: string) => {
    setValues((v) => ({ ...v, [field]: value }));
  };
  const setUnit = (index: number, field: keyof UnitFormValues) => (value: string) => {
    setValues((v) => ({
      ...v,
      units: v.units.map((u, i) => (i === index ? { ...u, [field]: value } : u)),
    }));
  };

  async function save() {
    setSaveError(undefined);
    const result = formToProperty(values, propertyId);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setErrors({});
    try {
      await repository.saveProperty(result.property);
      void navigate(returnPath ?? '/objekte');
    } catch (error) {
      setSaveError(errorMessage(error));
    }
  }

  async function remove() {
    try {
      await repository.deleteProperty(propertyId);
      void navigate('/objekte');
    } catch (error) {
      setSaveError(errorMessage(error));
    }
  }

  const errorCount = Object.keys(errors).length;

  return (
    <>
      <h1>{isNew ? 'Neues Objekt' : values.name || 'Objekt'}</h1>
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        {(errorCount > 0 || saveError) && (
          <FormErrorSummary
            message={saveError ?? 'Bitte die markierten Felder prüfen.'}
            focusKey={errors}
          />
        )}

        <fieldset className="card">
          <legend>Objekt</legend>
          <TextField
            label="Name des Objekts"
            hint="Nur für Sie, z. B. „Haus Musterstraße“."
            value={values.name}
            onChange={set('name')}
            error={errors.name}
          />
          <TextField
            label="Straße und Hausnummer"
            value={values.street}
            onChange={set('street')}
            error={errors.street}
          />
          <div className="field-row">
            <TextField
              label="PLZ"
              inputMode="numeric"
              value={values.zip}
              onChange={set('zip')}
              error={errors.zip}
            />
            <TextField label="Ort" value={values.city} onChange={set('city')} error={errors.city} />
          </div>
          <TextField
            label="Miteigentumsanteile gesamt (optional)"
            hint="Nur bei Eigentumswohnungen (WEG), z. B. 1000."
            inputMode="numeric"
            value={values.meaTotal}
            onChange={set('meaTotal')}
            error={errors.meaTotal}
          />
        </fieldset>

        <fieldset className="card" aria-describedby={errors.units ? 'units-error' : undefined}>
          <legend>Einheiten</legend>
          {errors.units && (
            <p id="units-error" className="field-error">
              {errors.units}
            </p>
          )}
          {values.units.map((unit, index) => (
            <div className="unit-row" key={unit.id}>
              <TextField
                label={`Bezeichnung Einheit ${String(index + 1)}`}
                hint="z. B. „EG links“ oder „Zimmer 2“"
                value={unit.label}
                onChange={setUnit(index, 'label')}
                error={errors[`units.${String(index)}.label`]}
              />
              <TextField
                label="Wohnfläche in m²"
                inputMode="decimal"
                value={unit.area}
                onChange={setUnit(index, 'area')}
                error={errors[`units.${String(index)}.area`]}
              />
              <TextField
                label="MEA (optional)"
                inputMode="numeric"
                value={unit.mea}
                onChange={setUnit(index, 'mea')}
                error={errors[`units.${String(index)}.mea`]}
              />
              <button
                type="button"
                className="button secondary"
                aria-label={`Einheit ${String(index + 1)} entfernen`}
                disabled={values.units.length === 1}
                onClick={() => {
                  setValues((v) => ({ ...v, units: v.units.filter((_, i) => i !== index) }));
                }}
              >
                Entfernen
              </button>
            </div>
          ))}
          <button
            type="button"
            className="button secondary"
            onClick={() => {
              setValues((v) => ({ ...v, units: [...v.units, emptyUnit(newId())] }));
            }}
          >
            Einheit hinzufügen
          </button>
        </fieldset>

        <fieldset
          className="card"
          aria-describedby={errors.landlord ? 'landlord-error' : undefined}
        >
          <legend>Absender auf der Abrechnung (für das PDF nötig)</legend>
          <p className="field-hint">Ihr Name und Ihre Anschrift als Vermieter.</p>
          {errors.landlord && (
            <p id="landlord-error" className="field-error">
              {errors.landlord}
            </p>
          )}
          <TextField
            label="Name (Absender)"
            value={values.landlordName}
            onChange={set('landlordName')}
            autoComplete="name"
          />
          <TextField
            label="Straße und Hausnummer (Absender)"
            value={values.landlordStreet}
            onChange={set('landlordStreet')}
          />
          <div className="field-row">
            <TextField
              label="PLZ (Absender)"
              inputMode="numeric"
              value={values.landlordZip}
              onChange={set('landlordZip')}
            />
            <TextField
              label="Ort (Absender)"
              value={values.landlordCity}
              onChange={set('landlordCity')}
            />
          </div>
        </fieldset>

        <div className="step-nav">
          <Link className="button secondary" to={returnPath ?? '/objekte'}>
            Abbrechen
          </Link>
          <button type="submit" className="button">
            Speichern
          </button>
        </div>
      </form>

      {!isNew && (
        <section className="card danger-zone" aria-labelledby="delete-title">
          <h2 id="delete-title">Objekt löschen</h2>
          {!confirmDelete ? (
            <button
              ref={confirmDeleteTrigger}
              type="button"
              className="button secondary"
              onClick={() => {
                setConfirmDelete(true);
              }}
            >
              Objekt löschen …
            </button>
          ) : (
            <div role="alertdialog" aria-labelledby="delete-question">
              <p id="delete-question">
                Wirklich löschen? Alle Mietverhältnisse und Abrechnungen dieses Objekts werden
                ebenfalls gelöscht. Das kann nicht rückgängig gemacht werden.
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
                  setConfirmDelete(false);
                }}
              >
                Nicht löschen
              </button>
            </div>
          )}
        </section>
      )}
    </>
  );
}
