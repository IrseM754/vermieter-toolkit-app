import { useState } from 'react';
import { Link } from 'react-router-dom';
import { formatGermanDate } from '../../core/dates';
import type { Property } from '../../core/domain';
import { computeStatement, type TenancyStatement } from '../../core/statement';
import { DISCLAIMER } from '../../core/texts';
import { statementPdfDefinition, statementPdfFileName } from '../../pdf/pdfDefinition';
import { downloadPdf } from '../../pdf/renderPdf';
import {
  buildStatementDocument,
  DEFAULT_CREDIT_TEXT,
  DEFAULT_LETTER,
} from '../../pdf/statementDocument';
import type { StatementDraft } from '../../storage/schema';
import { unverifiedRules } from '../../core/legal/constants';
import { RuleTag, RuleWarning } from '../components/RuleWarning';
import { CheckboxField, TextAreaField } from '../components/fields';
import { TextField } from '../components/TextField';
import {
  documentProblem,
  letterChanged,
  letterDateWarnings,
  parseOptionalDueDate,
  parseStatementDate,
  printedRules,
  statementDateField,
  type LetterValues,
} from '../forms/pdfStepModel';
import { localToday } from '../forms/statementForm';
import { errorMessage, useLoad, useRepository } from '../repository';
import { withReturn } from '../returnPath';

/**
 * Wizard step 8 (T-50b): letter date and one PDF per billed tenancy. The PDF is created in the
 * browser; nothing is uploaded. Drafts get an ENTWURF watermark.
 */
export function PdfStep({
  draft: initialDraft,
  property,
}: {
  draft: StatementDraft;
  property: Property;
}) {
  const repository = useRepository();
  const [draft, setDraft] = useState(initialDraft);
  const isFinal = draft.status === 'final';
  const [dateText, setDateText] = useState(() =>
    statementDateField(initialDraft, localToday(new Date())),
  );
  const [dateError, setDateError] = useState<string>();
  const [status, setStatus] = useState<string>();
  const [letter, setLetter] = useState<LetterValues>(() => initialDraft.letter ?? DEFAULT_LETTER);
  const objectionNote = letter.objectionNote === true;
  const [dueText, setDueText] = useState(() =>
    initialDraft.letter?.dueDate ? formatGermanDate(initialDraft.letter.dueDate) : '',
  );
  const [dueError, setDueError] = useState<string>();
  const [created, setCreated] = useState<ReadonlySet<string>>(new Set());
  const [rulesAcknowledged, setRulesAcknowledged] = useState(false);
  const data = useLoad(
    async () => computeStatement(await repository.loadStatementInput(initialDraft.id)),
    `pdf/${initialDraft.id}`,
  );

  if (data.state === 'loading') return <p>Wird berechnet …</p>;
  if (data.state === 'error') {
    return (
      <p role="alert" className="error-text">
        {data.message}
      </p>
    );
  }
  const result = data.data;
  if (!result.ok) {
    return (
      <p role="alert" className="error-box">
        Die Abrechnung kann noch nicht berechnet werden. Bitte zuerst die{' '}
        <Link to={`/abrechnung/${draft.id}/ergebnis`}>Fehler beheben</Link>.
      </p>
    );
  }

  /** Creates one PDF per given tenancy statement (one or all, T-54.21). */
  async function download(statements: readonly TenancyStatement[]) {
    setStatus(undefined);
    const parsed = parseStatementDate(dateText);
    if (!parsed.ok) {
      setDateError(parsed.error);
      return;
    }
    setDateError(undefined);
    const due = parseOptionalDueDate(dueText);
    if (!due.ok) {
      setDueError(due.error);
      return;
    }
    setDueError(undefined);
    const letterToUse: LetterValues = { ...letter };
    if (due.date === undefined) delete letterToUse.dueDate;
    else letterToUse.dueDate = due.date;
    let current = draft;
    try {
      // Date and texts may change after finalising too; they change no number (T-54.3).
      if (letterChanged(current, parsed.date, letterToUse)) {
        current = await repository.saveLetter(current.id, {
          statementDate: parsed.date,
          letter: letterToUse,
        });
        setDraft(current);
      }
      const names: string[] = [];
      for (const statement of statements) {
        const built = buildStatementDocument({
          statement,
          property,
          period: current.period,
          costItems: current.costItems,
          statementDate: parsed.date,
          includeObjectionNote: objectionNote,
          letter: letterToUse,
        });
        if (!built.ok) {
          setStatus(documentProblem(built.reason));
          return;
        }
        const fileName = statementPdfFileName(
          current.period,
          unitLabel.get(statement.tenancy.unitId) ?? '',
          statement.tenancy.tenantNames,
        );
        await downloadPdf(statementPdfDefinition(built.document, { draft: !isFinal }), fileName);
        names.push(fileName);
        setCreated((old) => new Set([...old, statement.tenancy.id]));
      }
      setStatus(
        names.length === 1
          ? `${names[0] ?? ''} wurde erstellt.`
          : `${String(names.length)} PDFs wurden erstellt.`,
      );
    } catch (error) {
      setStatus(`Das PDF konnte nicht erstellt werden: ${errorMessage(error)}`);
    }
  }

  const unitLabel = new Map(property.units.map((u) => [u.id, u.label]));
  const parsedDate = parseStatementDate(dateText);
  const dateWarnings = parsedDate.ok
    ? letterDateWarnings(
        parsedDate.date,
        draft.period,
        result.tenancies.some((t) => t.outcome === 'nachzahlung'),
      )
    : [];
  const noSender = !property.landlord;
  // T-54.29: while rules are unconfirmed, a final (sendable) PDF needs an explicit acknowledgement.
  const openRules = unverifiedRules(printedRules(result.rulesUsed, letter));
  const needsAcknowledgement = isFinal && openRules.length > 0;
  const blocked = noSender || (needsAcknowledgement && !rulesAcknowledged);

  return (
    <>
      <RuleWarning rules={printedRules(result.rulesUsed, letter)} />
      {!isFinal && (
        <p className="field-warning">
          Diese Abrechnung ist noch ein Entwurf. Die PDFs tragen das Wasserzeichen „ENTWURF“, bis
          Sie die Abrechnung im Schritt „Prüfung“ abschließen.
        </p>
      )}
      {draft.costItems.some((c) => c.key.type === 'fixedAmounts') && (
        <p className="field-hint">
          Legen Sie jedem Schreiben die Heizkostenabrechnung des Abrechnungsdienstes für die
          jeweilige Wohnung bei. Das PDF weist darauf hin.
        </p>
      )}
      {noSender && (
        <p className="error-box">
          Für das Schreiben fehlt der Absender.{' '}
          {isFinal ? (
            'Die abgeschlossene Abrechnung kann nicht mehr geändert werden. Legen Sie unten mit „Als Kopie neu bearbeiten“ eine Korrektur an und tragen Sie den Absender beim Objekt ein.'
          ) : (
            <Link to={withReturn(`/objekte/${property.id}`, `/abrechnung/${draft.id}/pdf`)}>
              Absender beim Objekt eintragen
            </Link>
          )}
        </p>
      )}
      <fieldset className="bare-fieldset">
        <TextField
          label="Datum des Schreibens"
          hint="TT.MM.JJJJ"
          value={dateText}
          onChange={setDateText}
          error={dateError}
        />
        {dateWarnings.map((w) => (
          <p key={w.text} className="field-warning" role="status">
            {w.text} <RuleTag rules={w.rules} />
          </p>
        ))}
        <TextAreaField
          label="Einleitung des Schreibens"
          hint="Steht nach der Anrede „Guten Tag …,“ vor der Aufstellung."
          rows={4}
          value={letter.intro}
          onChange={(intro) => {
            setLetter((l) => ({ ...l, intro }));
          }}
        />
        <TextField
          label="Grußformel"
          value={letter.closing}
          onChange={(closing) => {
            setLetter((l) => ({ ...l, closing }));
          }}
        />
        <TextField
          label="Zahlungsziel bei Nachzahlung (optional)"
          hint="TT.MM.JJJJ. Wird im Schreiben genannt, wenn ein Mieter nachzahlen muss."
          value={dueText}
          onChange={setDueText}
          error={dueError}
        />
        <TextField
          label="Ihre Bankverbindung für Nachzahlungen (optional)"
          hint="z. B. Kontoinhaber, IBAN und Bank. Wird nur auf diesem Gerät gespeichert."
          value={letter.bankDetails ?? ''}
          onChange={(bankDetails) => {
            setLetter((l) => ({ ...l, bankDetails }));
          }}
        />
        <TextField
          label="Satz bei Guthaben"
          value={letter.creditText ?? DEFAULT_CREDIT_TEXT}
          onChange={(creditText) => {
            setLetter((l) => ({ ...l, creditText }));
          }}
        />
        <CheckboxField
          label="Aufstellung der haushaltsnahen Dienstleistungen (§ 35a EStG) beifügen"
          hint="Nur wenn bei Kostenpositionen Arbeitskosten eingetragen sind."
          checked={letter.householdServices}
          onChange={(householdServices) => {
            setLetter((l) => ({ ...l, householdServices }));
          }}
        />
      </fieldset>
      <CheckboxField
        label="Hinweis auf die Einwendungsfrist der Mieter in das Schreiben aufnehmen"
        hint="Optional. Der Hinweis nennt die Frist nach § 556 Abs. 3 BGB."
        checked={objectionNote}
        onChange={(checked) => {
          setLetter((l) => ({ ...l, objectionNote: checked }));
        }}
      />
      {needsAcknowledgement && (
        <CheckboxField
          label="Mir ist bewusst, dass die Rechenregeln noch nicht rechtlich bestätigt sind. Ich prüfe die Abrechnung vor dem Versand selbst."
          hint={`Noch nicht bestätigt: ${openRules.join(', ')}`}
          checked={rulesAcknowledged}
          onChange={setRulesAcknowledged}
        />
      )}
      {result.tenancies.length > 1 && (
        <p>
          <button
            type="button"
            className="button"
            disabled={blocked}
            onClick={() => {
              void download(result.tenancies);
            }}
          >
            Alle {result.tenancies.length} PDFs herunterladen
          </button>
        </p>
      )}
      {result.tenancies.length === 0 ? (
        <p>Im Zeitraum wird kein Mieter abgerechnet.</p>
      ) : (
        <ul className="plain-list">
          {result.tenancies.map((statement) => (
            <li key={statement.tenancy.id}>
              <button
                type="button"
                className="button"
                disabled={blocked}
                onClick={() => {
                  void download([statement]);
                }}
              >
                PDF für {statement.tenancy.tenantNames.join(', ')} (
                {unitLabel.get(statement.tenancy.unitId) ?? ''}) herunterladen
              </button>
              {created.has(statement.tenancy.id) && <span className="muted"> ✓ erstellt</span>}
              {statement.advances.source !== 'override' && (
                <p className="field-hint">
                  Abgezogen werden die Vorauszahlungen laut Vertrag. Wenn nicht alle eingegangen
                  sind, tragen Sie im Schritt{' '}
                  <Link to={`/abrechnung/${draft.id}/vorauszahlungen`}>
                    „Vorauszahlungen &amp; Zahlungen“
                  </Link>{' '}
                  den erhaltenen Betrag ein. <RuleTag rules={['LR-15']} />
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
      {status && (
        <p role="status" className="muted">
          {status}
        </p>
      )}
      <p className="muted">Jedes PDF enthält in der Fußzeile den Hinweis: „{DISCLAIMER}“</p>
    </>
  );
}
