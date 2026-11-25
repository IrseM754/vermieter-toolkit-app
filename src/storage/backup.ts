/**
 * Backup export / import as a JSON file (T-31). The file is the user's only copy outside the
 * browser, so import is strict: format marker, schema version, zod validation and referential checks
 * all have to pass before anything in the database is touched. Import replaces all data atomically.
 */
import { z } from 'zod';
import { isoDateSchema, propertySchema, tenancySchema, idSchema } from '../core/domain';
import type { IsoDate } from '../core/dates';
import type { VermieterDb } from './db';
import { statementDraftSchema } from './schema';

export const BACKUP_FORMAT = 'vermieter-toolkit-backup';
export const BACKUP_VERSION = 1;

export const backupSchema = z.object({
  format: z.literal(BACKUP_FORMAT),
  version: z.literal(BACKUP_VERSION),
  exportedOn: isoDateSchema,
  properties: z.array(propertySchema),
  tenancies: z.array(z.object({ propertyId: idSchema, tenancy: tenancySchema })),
  statements: z.array(statementDraftSchema),
});

export type Backup = z.output<typeof backupSchema>;

export type ParseBackupResult = { ok: true; backup: Backup } | { ok: false; errors: string[] };

export async function exportBackup(db: VermieterDb, exportedOn: IsoDate): Promise<Backup> {
  const [properties, tenancies, statements] = await Promise.all([
    db.properties.toArray(),
    db.tenancies.toArray(),
    db.statements.toArray(),
  ]);
  const raw = {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedOn,
    properties: [...properties].sort((a, b) => a.id.localeCompare(b.id)),
    tenancies: [...tenancies]
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((r) => ({ propertyId: r.propertyId, tenancy: r.data })),
    statements: [...statements].sort((a, b) => a.id.localeCompare(b.id)).map((r) => r.data),
  };
  // Validate on the way out too: never hand the user a backup that cannot be imported again.
  return backupSchema.parse(raw);
}

export function serializeBackup(backup: Backup): string {
  return `${JSON.stringify(backup, null, 2)}\n`;
}

/** Suggested file name, e.g. "vermieter-toolkit-backup-2026-11-25.json". */
export function backupFileName(exportedOn: IsoDate): string {
  return `${BACKUP_FORMAT}-${exportedOn}.json`;
}

function referentialErrors(backup: Backup): string[] {
  const errors: string[] = [];
  const unitsByProperty = new Map(
    backup.properties.map((p) => [p.id, new Set(p.units.map((u) => u.id))]),
  );
  if (unitsByProperty.size !== backup.properties.length)
    errors.push('Doppelte Objekt-IDs in der Sicherung.');

  const tenancyIds = new Set<string>();
  for (const { propertyId, tenancy } of backup.tenancies) {
    if (tenancyIds.has(tenancy.id)) errors.push(`Doppelte Mietverhältnis-ID ${tenancy.id}.`);
    tenancyIds.add(tenancy.id);
    const units = unitsByProperty.get(propertyId);
    if (!units) errors.push(`Mietverhältnis ${tenancy.id} verweist auf ein unbekanntes Objekt.`);
    else if (!units.has(tenancy.unitId))
      errors.push(`Mietverhältnis ${tenancy.id} verweist auf eine unbekannte Einheit.`);
  }

  const statementIds = new Set<string>();
  for (const s of backup.statements) {
    if (statementIds.has(s.id)) errors.push(`Doppelte Abrechnungs-ID ${s.id}.`);
    statementIds.add(s.id);
    if (!unitsByProperty.has(s.propertyId))
      errors.push(`Abrechnung ${s.id} verweist auf ein unbekanntes Objekt.`);
  }
  return errors;
}

/** Parse and fully check a backup file's text. Touches nothing. Messages are German. */
export function parseBackup(text: string): ParseBackupResult {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, errors: ['Die Datei ist keine gültige JSON-Datei.'] };
  }
  if (
    typeof json !== 'object' ||
    json === null ||
    (json as { format?: unknown }).format !== BACKUP_FORMAT
  ) {
    return { ok: false, errors: ['Die Datei ist keine Sicherung des Vermieter-Toolkits.'] };
  }
  const version = (json as { version?: unknown }).version;
  if (typeof version === 'number' && version > BACKUP_VERSION) {
    return {
      ok: false,
      errors: [
        `Die Sicherung stammt aus einer neueren Programmversion (Format ${String(version)}). Bitte aktualisieren Sie die App.`,
      ],
    };
  }
  const parsed = backupSchema.safeParse(json);
  if (!parsed.success) {
    return {
      ok: false,
      errors: parsed.error.issues
        .slice(0, 10)
        .map((issue) => `${issue.path.join('.') || '(Datei)'}: ${issue.message}`),
    };
  }
  const errors = referentialErrors(parsed.data);
  return errors.length > 0 ? { ok: false, errors } : { ok: true, backup: parsed.data };
}

/** Replace ALL stored data with the backup, atomically. The UI must confirm with the user first. */
export async function importBackupReplacingAll(db: VermieterDb, backup: Backup): Promise<void> {
  const errors = referentialErrors(backup);
  if (errors.length > 0) throw new Error(errors.join(' '));
  await db.transaction('rw', db.properties, db.tenancies, db.statements, async () => {
    await Promise.all([db.properties.clear(), db.tenancies.clear(), db.statements.clear()]);
    await db.properties.bulkAdd(backup.properties);
    await db.tenancies.bulkAdd(
      backup.tenancies.map(({ propertyId, tenancy }) => ({
        id: tenancy.id,
        propertyId,
        data: tenancy,
      })),
    );
    await db.statements.bulkAdd(
      backup.statements.map((s) => ({ id: s.id, propertyId: s.propertyId, data: s })),
    );
  });
}
