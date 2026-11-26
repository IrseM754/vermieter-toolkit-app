import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { Property } from '../../core/domain';
import { ChangeRowsEditor } from '../components/ChangeRowsEditor';
import { CheckboxField, SelectField, TextAreaField } from '../components/fields';
import { TextField } from '../components/TextField';
import type { FormErrors } from '../forms/propertyForm';
import {
  formToTenancy,
  newTenancyForm,
  tenancyToForm,
  type TenancyFormValues,
} from '../forms/tenancyForm';
import { errorMessage, useLoad, useRepository } from '../repository';

const newId = () => crypto.randomUUID();

export function TenancyEditPage() {
  const { propertyId = '', tenancyId } = useParams();
  const repository = useRepository();
  const isNew = tenancyId === undefined;
  // Ids are created once in the loader, so saving twice never creates two tenancies.
  const loaded = useLoad(
    async () => {
      const property = await repository.getProperty(propertyId);
      if (isNew) {
        return { property, id: newId(), form: newTenancyForm(property.units[0]?.id ?? '', newId) };
      }
      const tenancy = (await repository.listTenancies(propertyId)).find((t) => t.id === tenancyId);
      if (!tenancy) throw new Error('Dieses Mietverhältnis wurde nicht gefunden.');
      return { property, id: tenancy.id, form: tenancyToForm(tenancy, newId) };
    },
    `${propertyId}/${tenancyId ?? 'new'}`,
  );

  if (loaded.state === 'loading') return <p>Wird geladen …</p>;
  if (loaded.state === 'error') {
    return (
      <>
        <h1>Mietverhältnis</h1>
        <p role="alert" className="error-text">
          {loaded.message}
        </p>
        <Link to={`/objekte/${propertyId}/mietverhaeltnisse`}>Zurück zur Übersicht</Link>
      </>
    );
  }
  return (
    <TenancyForm
      key={loaded.data.id}
      property={loaded.data.property}
      tenancyId={loaded.data.id}
      initial={loaded.data.form}
      isNew={isNew}
    />
  );
}

function TenancyForm({
  property,
  tenancyId,
  initial,
  isNew,
}: {
  property: Property;
  tenancyId: string;
  initial: TenancyFormValues;
  isNew: boolean;
}) {
  const repository = useRepository();
  const navigate = useNavigate();
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<FormErrors>({});
  const [saveError, setSaveError] = useState<string>();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const back = `/objekte/${property.id}/mietverhaeltnisse`;

  const set =
    <K extends keyof TenancyFormValues>(field: K) =>
    (value: TenancyFormValues[K]) => {
      setValues((v) => ({ ...v, [field]: value }));
    };

  async function save() {
    setSaveError(undefined);
    const result = formToTenancy(values, tenancyId);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setErrors({});
    try {
      await repository.saveTenancy(property.id, result.tenancy);
      void navigate(back);
    } catch (error) {
      setSaveError(errorMessage(error));
    }
  }

  async function remove() {
    try {
      await repository.deleteTenancy(tenancyId);
      void navigate(back);
    } catch (error) {
      setSaveError(errorMessage(error));
    }
  }

  return (
    <>
      <p>
        <Link to="/objekte">Objekte</Link> › <Link to={back}>{property.name}</Link>
      </p>
      <h1>{isNew ? 'Neues Mietverhältnis' : 'Mietverhältnis bearbeiten'}</h1>
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        {(Object.keys(errors).length > 0 || saveError) && (
          <div role="alert" className="error-box">
            {saveError ?? 'Bitte die markierten Felder prüfen.'}
          </div>
        )}
        <fieldset className="card">
          <legend>Wer und wann</legend>
          <SelectField
            label="Einheit"
            value={values.unitId}
            onChange={set('unitId')}
            options={property.units.map((u) => ({ value: u.id, label: u.label }))}
            error={errors.unitId}
          />
          <TextAreaField
            label={values.ownUse ? 'Name (Eigennutzung)' : 'Mieter'}
            hint="Ein Name pro Zeile, so wie er auf der Abrechnung stehen soll."
            value={values.tenantNames}
            onChange={set('tenantNames')}
            error={errors.tenantNames}
          />
          <div className="field-row">
            <TextField
              label="Mietbeginn"
              hint="TT.MM.JJJJ"
              value={values.start}
              onChange={set('start')}
              error={errors.start}
            />
            <TextField
              label="Mietende (leer = läuft noch)"
              hint="TT.MM.JJJJ"
              value={values.end}
              onChange={set('end')}
              error={errors.end}
            />
          </div>
          <CheckboxField
            label="Eigennutzung (ich oder meine Familie wohnen unentgeltlich hier)"
            hint="Die Kosten dieser Zeit tragen Sie selbst; es wird keine Abrechnung erstellt."
            checked={values.ownUse}
            onChange={set('ownUse')}
          />
        </fieldset>

        <ChangeRowsEditor
          name="persons"
          legend="Personen im Haushalt"
          valueLabel="Personen"
          inputMode="numeric"
          rows={values.persons}
          errors={errors}
          onChange={set('persons')}
          newKey={newId}
          addLabel="Änderung der Personenzahl hinzufügen"
        />

        {!values.ownUse && (
          <ChangeRowsEditor
            name="advances"
            legend="Monatliche Nebenkosten-Vorauszahlung"
            valueLabel="Betrag in €"
            valueHint="z. B. 150 oder 175,50"
            inputMode="decimal"
            rows={values.advances}
            errors={errors}
            onChange={set('advances')}
            newKey={newId}
            addLabel="Änderung der Vorauszahlung hinzufügen"
          />
        )}

        <div className="step-nav">
          <Link className="button secondary" to={back}>
            Abbrechen
          </Link>
          <button type="submit" className="button">
            Speichern
          </button>
        </div>
      </form>

      {!isNew && (
        <section className="card danger-zone" aria-labelledby="delete-title">
          <h2 id="delete-title">Mietverhältnis löschen</h2>
          {!confirmDelete ? (
            <button
              type="button"
              className="button secondary"
              onClick={() => {
                setConfirmDelete(true);
              }}
            >
              Mietverhältnis löschen …
            </button>
          ) : (
            <div role="alertdialog" aria-labelledby="delete-question">
              <p id="delete-question">
                Wirklich löschen? Das kann nicht rückgängig gemacht werden.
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
