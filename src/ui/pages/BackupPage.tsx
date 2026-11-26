import { useEffect, useState } from 'react';
import { backupFileName, parseBackup, serializeBackup, type Backup } from '../../storage/backup';
import { backupSummary } from '../forms/backupModel';
import { localToday } from '../forms/statementForm';
import { errorMessage, useRepository } from '../repository';

/**
 * Datensicherung (T-49.14): export all data as a JSON file and import it again. Everything happens
 * in the browser; the file is created locally and nothing is sent anywhere (CLAUDE.md §6).
 */
export function BackupPage() {
  const repository = useRepository();
  const [exportStatus, setExportStatus] = useState<string>();
  const [pending, setPending] = useState<Backup>();
  const [importErrors, setImportErrors] = useState<string[]>([]);
  const [importDone, setImportDone] = useState(false);
  const [persisted, setPersisted] = useState<boolean>();

  // Ask the browser not to evict the data under storage pressure (no prompt in most browsers).
  useEffect(() => {
    const storage = typeof navigator !== 'undefined' ? navigator.storage : undefined;
    if (!storage?.persist) return;
    void storage
      .persist()
      .then(setPersisted)
      .catch(() => {
        setPersisted(false);
      });
  }, []);

  async function download() {
    setExportStatus(undefined);
    try {
      const today = localToday(new Date());
      const backup = await repository.exportBackup(today);
      const blob = new Blob([serializeBackup(backup)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = backupFileName(today);
      link.click();
      // Revoking at once can abort the download in some browsers (T-54.26).
      setTimeout(() => {
        URL.revokeObjectURL(url);
      }, 30_000);
      setExportStatus(`Gespeichert als ${backupFileName(today)}. ${backupSummary(backup)}`);
    } catch (error) {
      setExportStatus(`Die Sicherung konnte nicht erstellt werden: ${errorMessage(error)}`);
    }
  }

  async function chooseFile(file: File | undefined) {
    setPending(undefined);
    setImportErrors([]);
    setImportDone(false);
    if (!file) return;
    const result = parseBackup(await file.text());
    if (result.ok) setPending(result.backup);
    else setImportErrors(result.errors);
  }

  async function replaceAll() {
    if (!pending) return;
    try {
      await repository.importBackupReplacingAll(pending);
      setPending(undefined);
      setImportDone(true);
    } catch (error) {
      setImportErrors([errorMessage(error)]);
    }
  }

  return (
    <>
      <h1>Datensicherung</h1>
      <p>
        Ihre Daten liegen nur in diesem Browser auf diesem Gerät. Wenn der Browser-Speicher gelöscht
        wird, sind sie weg. Speichern Sie deshalb regelmäßig eine Sicherungsdatei, z. B. auf einem
        USB-Stick.
      </p>
      {persisted === false && (
        <p className="field-warning" role="status">
          Der Browser hat den dauerhaften Speicher nicht bestätigt. Eine Sicherungsdatei ist daher
          besonders wichtig.
        </p>
      )}

      <section className="card" aria-labelledby="export-title">
        <h2 id="export-title">Sicherung speichern</h2>
        <p>Erstellt eine Datei mit allen Objekten, Mietverhältnissen und Abrechnungen.</p>
        <button
          type="button"
          className="button"
          onClick={() => {
            void download();
          }}
        >
          Sicherungsdatei speichern
        </button>
        {exportStatus && (
          <p role="status" className="muted">
            {exportStatus}
          </p>
        )}
      </section>

      <section className="card" aria-labelledby="import-title">
        <h2 id="import-title">Sicherung wiederherstellen</h2>
        <p>
          Lädt eine Sicherungsdatei.{' '}
          <strong>Alle Daten in diesem Browser werden dabei ersetzt.</strong>
        </p>
        <div className="field">
          <label htmlFor="backup-file">Sicherungsdatei auswählen</label>
          <input
            id="backup-file"
            type="file"
            accept=".json,application/json"
            onChange={(e) => {
              void chooseFile(e.target.files?.[0]);
            }}
          />
        </div>
        {importErrors.length > 0 && (
          <div role="alert" className="error-box">
            Die Datei kann nicht geladen werden:
            <ul>
              {importErrors.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          </div>
        )}
        {pending && (
          <div role="alertdialog" aria-labelledby="import-question">
            <p id="import-question">
              {backupSummary(pending)} Alle jetzigen Daten in diesem Browser ersetzen? Das kann
              nicht rückgängig gemacht werden. Speichern Sie vorher am besten eine Sicherung der
              jetzigen Daten.
            </p>
            <button
              type="button"
              className="button danger"
              onClick={() => {
                void replaceAll();
              }}
            >
              Daten ersetzen
            </button>{' '}
            <button
              type="button"
              autoFocus
              className="button secondary"
              onClick={() => {
                setPending(undefined);
              }}
            >
              Abbrechen
            </button>
          </div>
        )}
        {importDone && <p role="status">Die Sicherung wurde wiederhergestellt.</p>}
      </section>
    </>
  );
}
