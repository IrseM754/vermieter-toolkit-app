import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { CostCategory, Property } from '../../core/domain';
import { useConfirmDialog } from '../components/useConfirmDialog';
import { BETRKV_CATEGORIES } from '../../core/legal/constants';
import { ChangeRowsEditor } from '../components/ChangeRowsEditor';
import { FormErrorSummary } from '../components/FormErrorSummary';
import { CheckboxField, SelectField, TextAreaField } from '../components/fields';
import { TextField } from '../components/TextField';
import type { FormErrors } from '../forms/propertyForm';
import {
  formToTenancy,
  newTenancyForm,
  tenancyFormWarnings,
  tenancyToForm,
  type TenancyFormValues,
} from '../forms/tenancyForm';
import { useReturnPath } from '../returnPath';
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
  const [confirmDelete, setConfirmDelete, confirmDeleteTrigger] = useConfirmDialog();
  const [usedIn, setUsedIn] = useState<string[]>([]);
  const warnings = tenancyFormWarnings(values);
  const list = `/objekte/${property.id}/mietverhaeltnisse`;
  // Opened from the wizard: go back there after saving or cancelling (T-49.13).
  const back = useReturnPath() ?? list;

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

  async function askDelete() {
    try {
      const drafts = await repository.draftsReferencingTenancy(property.id, tenancyId);
      setUsedIn(drafts.map((d) => `„${d.title}“`));
    } catch {
      setUsedIn([]);
    }
    setConfirmDelete(true);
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
        <Link to="/objekte">Objekte</Link> › <Link to={list}>{property.name}</Link>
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
          <FormErrorSummary
            message={saveError ?? 'Bitte die markierten Felder prüfen.'}
            focusKey={errors}
          />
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
          {warnings.ownUseAdvances && (
            <p className="field-warning" role="status">
              {warnings.ownUseAdvances}
            </p>
          )}
        </fieldset>

        <ChangeRowsEditor
          name="persons"
          legend="Personen im Haushalt"
          valueLabel="Personen"
          valueHint="Alle Personen, die in der Wohnung leben. Wird für Kosten gebraucht, die nach Personen verteilt werden."
          inputMode="numeric"
          rows={values.persons}
          errors={errors}
          onChange={set('persons')}
          newKey={newId}
          addLabel="Änderung der Personenzahl hinzufügen"
          warning={warnings.persons}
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

        {!values.ownUse && (
          <fieldset className="card">
            <legend>Laut Mietvertrag umlegbare Kosten</legend>
            <CheckboxField
              label="Ich habe im Mietvertrag nachgesehen, welche Kosten umgelegt werden dürfen"
              hint="Solange das nicht angekreuzt ist, gelten alle Kostenarten als vereinbart. Bitte im Mietvertrag prüfen: Nur dort genannte Kosten dürfen abgerechnet werden."
              checked={values.leaseCategoriesRecorded}
              onChange={set('leaseCategoriesRecorded')}
            />
            {values.leaseCategoriesRecorded && (
              <div role="group" aria-label="Kostenarten laut Mietvertrag" className="category-list">
                {BETRKV_CATEGORIES.map((c) => {
                  const key = c.key as CostCategory;
                  return (
                    <CheckboxField
                      key={c.key}
                      label={`Nr. ${String(c.nr)} ${c.label}`}
                      checked={values.leaseCategories.includes(key)}
                      onChange={(checked) => {
                        setValues((v) => ({
                          ...v,
                          leaseCategories: checked
                            ? [...v.leaseCategories, key]
                            : v.leaseCategories.filter((k) => k !== key),
                        }));
                      }}
                    />
                  );
                })}
                {warnings.leaseCategories && (
                  <p className="field-warning" role="status">
                    {warnings.leaseCategories}
                  </p>
                )}
                <p className="field-hint">
                  Nicht angekreuzte Kosten tragen Sie für diesen Mieter selbst. Die anderen Mieter
                  zahlen dadurch nicht mehr.
                </p>
              </div>
            )}
          </fieldset>
        )}

        {!values.ownUse && (
          <fieldset
            className="card"
            aria-describedby={errors.mailing ? 'mailing-error' : undefined}
          >
            <legend>Neue Anschrift nach Auszug (optional)</legend>
            <p className="field-hint">
              Wohin die Abrechnung geschickt werden soll, wenn der Mieter nicht mehr in der Wohnung
              wohnt.
            </p>
            {errors.mailing && (
              <p id="mailing-error" className="field-error">
                {errors.mailing}
              </p>
            )}
            <TextField
              label="Straße und Hausnummer (neue Anschrift)"
              value={values.mailingStreet}
              onChange={set('mailingStreet')}
            />
            <div className="field-row">
              <TextField
                label="PLZ (neue Anschrift)"
                inputMode="numeric"
                value={values.mailingZip}
                onChange={set('mailingZip')}
              />
              <TextField
                label="Ort (neue Anschrift)"
                value={values.mailingCity}
                onChange={set('mailingCity')}
              />
            </div>
          </fieldset>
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
              ref={confirmDeleteTrigger}
              type="button"
              className="button secondary"
              onClick={() => {
                void askDelete();
              }}
            >
              Mietverhältnis löschen …
            </button>
          ) : (
            <div role="alertdialog" aria-labelledby="delete-question">
              <p id="delete-question">
                Wirklich löschen? Das kann nicht rückgängig gemacht werden.
              </p>
              {usedIn.length > 0 && (
                <p className="error-box">
                  Dieses Mietverhältnis wird in {usedIn.join(', ')} verwendet (Beträge oder
                  Zahlungen für diesen Mieter). Nach dem Löschen müssen Sie diese Abrechnung prüfen
                  und die Einträge anpassen.
                </p>
              )}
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
