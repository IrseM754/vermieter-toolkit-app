import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { Property } from '../../core/domain';
import { useConfirmDialog } from '../components/useConfirmDialog';
import { CATEGORY_HELP } from '../../core/legal/categoryHelp';
import { BETRKV_CATEGORIES, NON_ALLOCATABLE_CATEGORIES } from '../../core/legal/constants';
import { checkCostItem } from '../../core/validation';
import type { StatementDraft } from '../../storage/schema';
import { RuleTag } from '../components/RuleWarning';
import { FormErrorSummary } from '../components/FormErrorSummary';
import { CheckboxField, SelectField, TextAreaField } from '../components/fields';
import { TextField } from '../components/TextField';
import {
  costItemToForm,
  emptyCostItemForm,
  formToCostItem,
  KEY_OPTIONS,
  withCategory,
  type CostItemFormValues,
} from '../forms/costItemForm';
import { isHeatingCategory } from '../forms/heatingForm';
import type { FormErrors } from '../forms/propertyForm';
import { errorMessage, useLoad, useRepository } from '../repository';

const ALL_CATEGORY_OPTIONS = [
  { value: '', label: 'Bitte wählen …' },
  ...BETRKV_CATEGORIES.map((c) => ({ value: c.key, label: `Nr. ${String(c.nr)}: ${c.label}` })),
  ...NON_ALLOCATABLE_CATEGORIES.map((c) => ({
    value: c.key,
    label: `Keine Betriebskosten: ${c.label}`,
  })),
];

const SEVERITY_LABEL = { error: 'Fehler', warn: 'Hinweis', info: 'Info' } as const;

export function CostItemEditPage() {
  const { statementId = '', itemId } = useParams();
  const repository = useRepository();
  const data = useLoad(
    () => repository.loadStatementContext(statementId),
    `${statementId}/${itemId ?? 'neu'}`,
  );

  if (data.state === 'loading') return <p>Wird geladen …</p>;
  if (data.state === 'error') {
    return (
      <p role="alert" className="error-text">
        {data.message}
      </p>
    );
  }
  const { draft, property } = data.data;
  const existing = itemId === undefined ? undefined : draft.costItems.find((c) => c.id === itemId);
  if (itemId !== undefined && existing === undefined) {
    return (
      <>
        <h1>Kostenposition</h1>
        <p role="alert" className="error-text">
          Diese Kostenposition gibt es nicht (mehr).
        </p>
        <Link to={`/abrechnung/${statementId}/kosten`}>Zurück zu den Kosten</Link>
      </>
    );
  }
  return (
    <CostItemForm
      key={itemId ?? 'neu'}
      draft={draft}
      property={property}
      initial={
        existing
          ? costItemToForm(existing, property.units)
          : emptyCostItemForm(crypto.randomUUID(), property.units)
      }
      isNew={existing === undefined}
    />
  );
}

interface FormProps {
  draft: StatementDraft;
  property: Property;
  initial: CostItemFormValues;
  isNew: boolean;
}

function CostItemForm({ draft, property, initial, isNew }: FormProps) {
  const repository = useRepository();
  const navigate = useNavigate();
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<FormErrors>({});
  const [saveError, setSaveError] = useState<string>();
  const [confirmDelete, setConfirmDelete, confirmDeleteTrigger] = useConfirmDialog();
  const back = `/abrechnung/${draft.id}/kosten`;
  const readOnly = draft.status === 'final';
  const units = property.units;
  // Heating and hot water are entered on the "Heizkosten" step; an existing heating item that uses
  // a simple key can still be edited here.
  const categoryOptions = ALL_CATEGORY_OPTIONS.filter(
    (o) => !isHeatingCategory(o.value) || o.value === initial.category,
  );

  const set =
    <K extends keyof CostItemFormValues>(field: K) =>
    (value: CostItemFormValues[K]) => {
      setValues((v) => ({ ...v, [field]: value }));
    };

  // Live hints: as soon as the entries form a valid item, show the per-item checks.
  const preview = formToCostItem(values, units);
  const issues = preview.ok ? checkCostItem(preview.item, draft.period) : [];

  async function persist(costItems: StatementDraft['costItems']) {
    setSaveError(undefined);
    try {
      await repository.saveStatement({ ...draft, costItems });
      void navigate(back);
    } catch (error) {
      setSaveError(errorMessage(error));
    }
  }

  async function save() {
    const result = formToCostItem(values, units);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setErrors({});
    const item = result.item;
    await persist(
      isNew
        ? [...draft.costItems, item]
        : draft.costItems.map((c) => (c.id === item.id ? item : c)),
    );
  }

  const help =
    values.category === ''
      ? 'Wählen Sie die Kostenart nach § 2 Betriebskostenverordnung.'
      : CATEGORY_HELP[values.category as keyof typeof CATEGORY_HELP];
  const keyHint = KEY_OPTIONS.find((o) => o.value === values.keyType)?.hint;

  return (
    <>
      <p>
        <Link to={back}>Kosten</Link> › {draft.title}
      </p>
      <h1>{isNew ? 'Kostenposition hinzufügen' : 'Kostenposition bearbeiten'}</h1>
      {readOnly && (
        <p className="card" role="note">
          Diese Abrechnung ist abgeschlossen. Die Angaben können nur noch angesehen werden.
        </p>
      )}
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <fieldset disabled={readOnly} className="bare-fieldset">
          {(Object.keys(errors).length > 0 || saveError) && (
            <FormErrorSummary
              message={saveError ?? errors.form ?? 'Bitte die markierten Felder prüfen.'}
              focusKey={errors}
            />
          )}
          <fieldset className="card">
            <legend>Was wurde bezahlt?</legend>
            <RuleTag rules={['LR-01', 'LR-05', 'LR-16']} />
            <SelectField
              label="Kostenart"
              value={values.category}
              onChange={(v) => {
                setValues((old) => withCategory(old, v, isNew));
              }}
              options={categoryOptions}
              error={errors.category}
              hint={help}
            />
            <TextField
              label="Bezeichnung"
              hint="Wie auf der Rechnung, z. B. „Grundsteuer 2025“ oder „Müllabfuhr Stadtwerke“."
              value={values.label}
              onChange={set('label')}
              error={errors.label}
            />
            <TextField
              label="Betrag für das ganze Haus in €"
              hint="Der Anteil, der auf den Abrechnungszeitraum entfällt. Gutschriften mit Minus, z. B. -25,00."
              value={values.amount}
              onChange={set('amount')}
              error={errors.amount}
              inputMode="decimal"
            />
            <CheckboxField
              label="Im Mietvertrag als umlegbar vereinbart"
              checked={values.agreedInLease}
              onChange={set('agreedInLease')}
              hint="Nur vereinbarte Betriebskosten dürfen umgelegt werden. Ohne Haken tragen Sie die Kosten selbst."
            />
          </fieldset>

          <fieldset className="card">
            <legend>Wie wird verteilt?</legend>
            <RuleTag rules={['LR-06', 'LR-11']} />
            {values.keyType === 'kept' ? (
              <p>
                Diese Position wird nach der Heizkostenabrechnung verteilt. Den Schlüssel ändern Sie
                im Schritt „Heizkosten“.
              </p>
            ) : (
              <>
                <SelectField
                  label="Verteilerschlüssel"
                  value={values.keyType}
                  onChange={(v) => {
                    set('keyType')(v as CostItemFormValues['keyType']);
                  }}
                  options={[{ value: '', label: 'Bitte wählen …' }, ...KEY_OPTIONS]}
                  error={errors.keyType}
                  hint={keyHint}
                />
                {values.keyType === 'direct' && (
                  <SelectField
                    label="Einheit"
                    value={values.directUnitId}
                    onChange={set('directUnitId')}
                    options={units.map((u) => ({ value: u.id, label: u.label }))}
                    error={errors.directUnitId}
                  />
                )}
                {(values.keyType === 'consumption' || values.keyType === 'customRatio') && (
                  <div className="field-row">
                    {units.map((u) => (
                      <TextField
                        key={u.id}
                        label={`${values.keyType === 'consumption' ? 'Verbrauch' : 'Anteile'} ${u.label}`}
                        value={values.unitValues[u.id] ?? ''}
                        onChange={(v) => {
                          setValues((old) => ({
                            ...old,
                            unitValues: { ...old.unitValues, [u.id]: v },
                          }));
                        }}
                        error={errors[`unitValues.${u.id}`]}
                        inputMode="numeric"
                      />
                    ))}
                  </div>
                )}
              </>
            )}
          </fieldset>

          <fieldset className="card">
            <legend>Optional</legend>
            <RuleTag rules={['LR-09']} />
            <TextField
              label="Davon Arbeitskosten für haushaltsnahe Dienstleistungen in €"
              hint="Nur Lohn- und Fahrtkosten (z. B. Hausmeister, Reinigung, Gartenpflege), für die Steuerbescheinigung nach § 35a EStG. Leer lassen, wenn unbekannt."
              value={values.labour}
              onChange={set('labour')}
              error={errors.labour}
              inputMode="decimal"
            />
            <TextAreaField
              label="Notiz (nur für Sie)"
              value={values.note}
              onChange={set('note')}
              error={errors.note}
            />
          </fieldset>

          {issues.length > 0 && (
            <section className="card" aria-labelledby="item-hints">
              <h2 id="item-hints">Hinweise zu dieser Position</h2>
              <ul className="issue-list">
                {issues.map((issue, index) => (
                  <li
                    key={`${issue.code}-${String(index)}`}
                    className={`issue issue-${issue.severity}`}
                  >
                    <strong>{SEVERITY_LABEL[issue.severity]}:</strong> {issue.message}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </fieldset>
        <div className="step-nav">
          <Link className="button secondary" to={back}>
            {readOnly ? 'Zurück' : 'Abbrechen'}
          </Link>
          {!readOnly && (
            <button type="submit" className="button">
              Speichern
            </button>
          )}
        </div>
      </form>

      {!isNew && !readOnly && (
        <section className="card danger-zone" aria-labelledby="delete-title">
          <h2 id="delete-title">Kostenposition löschen</h2>
          {!confirmDelete ? (
            <button
              ref={confirmDeleteTrigger}
              type="button"
              className="button secondary"
              onClick={() => {
                setConfirmDelete(true);
              }}
            >
              Kostenposition löschen …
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
                  void persist(draft.costItems.filter((c) => c.id !== values.id));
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
