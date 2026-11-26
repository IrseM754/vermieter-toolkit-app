import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { Property } from '../../core/domain';
import { useConfirmDialog } from '../components/useConfirmDialog';
import {
  BETRKV_CATEGORIES,
  HEATING_CONSUMPTION_SHARE_MAX_PERCENT,
  HEATING_CONSUMPTION_SHARE_MIN_PERCENT,
} from '../../core/legal/constants';
import { CATEGORY_HELP } from '../../core/legal/categoryHelp';
import { formatEuro, parseEuro, sumCents } from '../../core/money';
import { checkCostItem } from '../../core/validation';
import type { StatementDraft } from '../../storage/schema';
import { CheckboxField, SelectField, TextAreaField } from '../components/fields';
import { FormErrorSummary } from '../components/FormErrorSummary';
import { RuleWarning } from '../components/RuleWarning';
import { TextField } from '../components/TextField';
import {
  emptyHeatingForm,
  formToHeatingItem,
  HEATING_CATEGORY_KEYS,
  heatingItemToForm,
  heatingParties,
  isHeatingItem,
  referencedParties,
  type HeatingFormValues,
  type HeatingParty,
} from '../forms/heatingForm';
import type { FormErrors } from '../forms/propertyForm';
import { errorMessage, useLoad, useRepository } from '../repository';

const CATEGORY_OPTIONS = HEATING_CATEGORY_KEYS.map((key) => {
  const c = BETRKV_CATEGORIES.find((cat) => cat.key === key);
  return { value: key, label: c ? `Nr. ${String(c.nr)}: ${c.label}` : key };
});

const METHOD_OPTIONS = [
  { value: 'provider', label: 'Ergebnis der Heizkostenabrechnung übernehmen (z. B. ista, Techem)' },
  { value: 'manual', label: 'Selbst aufteilen (Verbrauch und Wohnfläche)' },
  {
    value: 'interim',
    label: 'Selbst aufteilen mit Zwischenablesung beim Mieterwechsel (Verbrauch je Mieter)',
  },
];

const SEVERITY_LABEL = { error: 'Fehler', warn: 'Hinweis', info: 'Info' } as const;
const RANGE = `${String(HEATING_CONSUMPTION_SHARE_MIN_PERCENT)}–${String(HEATING_CONSUMPTION_SHARE_MAX_PERCENT)} %`;

export function HeatingItemEditPage() {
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
  const { draft, property, tenancies } = data.data;
  const existing = itemId === undefined ? undefined : draft.costItems.find((c) => c.id === itemId);
  if (itemId !== undefined && (existing === undefined || !isHeatingItem(existing))) {
    return (
      <>
        <h1>Heizkosten</h1>
        <p role="alert" className="error-text">
          Diese Heizkosten-Position gibt es nicht (mehr).
        </p>
        <Link to={`/abrechnung/${statementId}/heizkosten`}>Zurück zu den Heizkosten</Link>
      </>
    );
  }
  return (
    <HeatingForm
      key={itemId ?? 'neu'}
      draft={draft}
      property={property}
      parties={heatingParties(tenancies, property.units, draft.period, referencedParties(existing))}
      initial={
        existing
          ? heatingItemToForm(existing, property.units)
          : emptyHeatingForm(crypto.randomUUID(), property.units)
      }
      isNew={existing === undefined}
    />
  );
}

interface FormProps {
  draft: StatementDraft;
  property: Property;
  parties: HeatingParty[];
  initial: HeatingFormValues;
  isNew: boolean;
}

function HeatingForm({ draft, property, parties, initial, isNew }: FormProps) {
  const repository = useRepository();
  const navigate = useNavigate();
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<FormErrors>({});
  const [saveError, setSaveError] = useState<string>();
  const [confirmDelete, setConfirmDelete, confirmDeleteTrigger] = useConfirmDialog();
  const back = `/abrechnung/${draft.id}/heizkosten`;
  const readOnly = draft.status === 'final';
  const units = property.units;

  const set =
    <K extends keyof HeatingFormValues>(field: K) =>
    (value: HeatingFormValues[K]) => {
      setValues((v) => ({ ...v, [field]: value }));
    };

  const preview = formToHeatingItem(values, units, parties);
  const issues = preview.ok ? checkCostItem(preview.item, draft.period) : [];
  const enteredParts = parties
    .map((p) => parseEuro(values.partyAmounts[p.key] ?? ''))
    .flatMap((r) => (r.ok ? [r.value] : []));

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
    const result = formToHeatingItem(values, units, parties);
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

  return (
    <>
      <p>
        <Link to={back}>Heizkosten</Link> › {draft.title}
      </p>
      <h1>{isNew ? 'Heizkosten erfassen' : 'Heizkosten bearbeiten'}</h1>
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
            <legend>Welche Kosten?</legend>
            <SelectField
              label="Kostenart"
              value={values.category}
              onChange={(v) => {
                set('category')(v as HeatingFormValues['category']);
              }}
              options={CATEGORY_OPTIONS}
              hint={CATEGORY_HELP[values.category]}
            />
            <TextField
              label="Bezeichnung"
              hint="Z. B. „Heiz- und Warmwasserkosten laut ista 2025“."
              value={values.label}
              onChange={set('label')}
              error={errors.label}
            />
            <TextField
              label="Gesamtkosten für das ganze Haus in €"
              hint="Wie in der Heizkostenabrechnung des Dienstleisters bzw. Ihren Rechnungen."
              value={values.amount}
              onChange={set('amount')}
              error={errors.amount}
              inputMode="decimal"
            />
            <CheckboxField
              label="Im Mietvertrag als umlegbar vereinbart"
              checked={values.agreedInLease}
              onChange={set('agreedInLease')}
            />
          </fieldset>

          <fieldset className="card">
            <legend>Wie wird verteilt?</legend>
            <RuleWarning
              rules={
                values.method === 'manual'
                  ? ['LR-07', 'LR-06']
                  : values.method === 'interim'
                    ? ['LR-07', 'LR-06', 'LR-12']
                    : ['LR-07', 'LR-12']
              }
            />
            <SelectField
              label="Verfahren"
              value={values.method}
              onChange={(v) => {
                set('method')(v as HeatingFormValues['method']);
              }}
              options={METHOD_OPTIONS}
              hint={
                values.method === 'provider'
                  ? 'Übertragen Sie den Betrag je Mieter aus der Abrechnung des Dienstleisters. Der Anteil für Leerstand oder Eigennutzung gehört in die Zeile „Vermieter“.'
                  : values.method === 'interim'
                    ? `Heiz- und Warmwasserkosten werden zu ${RANGE} nach Verbrauch verteilt, der Rest nach Wohnfläche und Tagen. Wurde beim Mieterwechsel zwischenabgelesen, tragen Sie den Verbrauch je Mieter ein: für den Auszug bis zur Zwischenablesung, für den Einzug ab dann.`
                    : `Heiz- und Warmwasserkosten werden zu ${RANGE} nach Verbrauch verteilt, der Rest nach Wohnfläche. Tragen Sie den Verbrauch je Einheit ein, wie er an den Wärme- bzw. Warmwasserzählern abgelesen wurde.`
              }
            />
            {values.method === 'provider' ? (
              <>
                {errors.parties && (
                  <p className="field-error" role="alert">
                    {errors.parties}
                  </p>
                )}
                {parties.map((p) => (
                  <TextField
                    key={p.key}
                    label={`Betrag ${p.label} in €`}
                    value={values.partyAmounts[p.key] ?? ''}
                    onChange={(v) => {
                      setValues((old) => ({
                        ...old,
                        partyAmounts: { ...old.partyAmounts, [p.key]: v },
                      }));
                    }}
                    error={errors[`party.${p.key}`]}
                    inputMode="decimal"
                  />
                ))}
                <p className="muted" aria-live="polite">
                  Summe der Einzelbeträge: {formatEuro(sumCents(enteredParts))}
                </p>
                <TextField
                  label="Verbrauchsanteil laut Abrechnung in % (optional)"
                  hint={`Steht meist in der Abrechnung, z. B. „70 % Verbrauchskosten“. Erlaubt sind ${RANGE}.`}
                  value={values.providerSharePercent}
                  onChange={set('providerSharePercent')}
                  error={errors.providerSharePercent}
                  inputMode="numeric"
                />
              </>
            ) : values.method === 'interim' ? (
              <>
                <TextField
                  label="Anteil nach Verbrauch in %"
                  hint={`Zwischen ${RANGE} (Heizkostenverordnung).`}
                  value={values.consumptionPercent}
                  onChange={set('consumptionPercent')}
                  error={errors.consumptionPercent}
                  inputMode="numeric"
                />
                {errors.readings && (
                  <p className="field-error" role="alert">
                    {errors.readings}
                  </p>
                )}
                {parties.map((p) => (
                  <TextField
                    key={p.key}
                    label={`Verbrauch ${p.label}`}
                    {...(p.party.kind === 'landlord'
                      ? { hint: 'Nur bei Leerstand oder Eigennutzung, sonst leer lassen.' }
                      : {})}
                    value={values.partyReadings[p.key] ?? ''}
                    onChange={(v) => {
                      setValues((old) => ({
                        ...old,
                        partyReadings: { ...old.partyReadings, [p.key]: v },
                      }));
                    }}
                    error={errors[`reading.${p.key}`]}
                    inputMode="numeric"
                  />
                ))}
              </>
            ) : (
              <>
                {values.category === 'heizung_warmwasser_verbunden' && (
                  <p className="field-warning" role="status">
                    Bei eigener Aufteilung bitte Heizung (Nr. 4) und Warmwasser (Nr. 5) als
                    getrennte Positionen erfassen, jeweils mit dem passenden Verbrauch.
                  </p>
                )}
                <TextField
                  label="Anteil nach Verbrauch in %"
                  hint={`Zwischen ${RANGE} (Heizkostenverordnung).`}
                  value={values.consumptionPercent}
                  onChange={set('consumptionPercent')}
                  error={errors.consumptionPercent}
                  inputMode="numeric"
                />
                <div className="field-row">
                  {units.map((u) => (
                    <TextField
                      key={u.id}
                      label={`Verbrauch ${u.label}`}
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
              </>
            )}
          </fieldset>

          <fieldset className="card">
            <legend>Optional</legend>
            <TextField
              label="Davon Arbeitskosten für haushaltsnahe Dienstleistungen in €"
              hint="Nur Lohn- und Fahrtkosten, für die Bescheinigung nach § 35a EStG. Leer lassen, wenn unbekannt. Bei Beträgen des Abrechnungsdienstes werden sie im Verhältnis der Heizkostenbeträge auf die Mieter verteilt; das PDF weist darauf hin."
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
          <h2 id="delete-title">Position löschen</h2>
          {!confirmDelete ? (
            <button
              ref={confirmDeleteTrigger}
              type="button"
              className="button secondary"
              onClick={() => {
                setConfirmDelete(true);
              }}
            >
              Position löschen …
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
