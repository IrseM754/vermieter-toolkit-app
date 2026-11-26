/**
 * Repository layer (T-30): the only way UI code reads or writes stored data.
 * Every write is validated with the zod schemas; every read is re-validated, so corrupted or
 * outdated records surface as a RepositoryError instead of wrong numbers.
 */
import { formatGermanDate, isoDate, overlap, type IsoDate } from '../core/dates';
import {
  MAX_SUPPORTED_DATE,
  propertySchema,
  tenancySchema,
  type Property,
  type StatementInput,
  type Tenancy,
} from '../core/domain';
import { exportBackup, importBackupReplacingAll, type Backup } from './backup';
import type { VermieterDb } from './db';
import { statementDraftSchema, type StatementDraft } from './schema';

export class RepositoryError extends Error {
  override name = 'RepositoryError';
}

function parseOrThrow<T>(
  schema: {
    safeParse(
      v: unknown,
    ): { success: true; data: T } | { success: false; error: { message: string } };
  },
  value: unknown,
  what: string,
): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new RepositoryError(`${what} ist ungültig: ${result.error.message}`);
  return result.data;
}

export function createRepository(db: VermieterDb) {
  async function requireProperty(propertyId: string): Promise<Property> {
    const raw = await db.properties.get(propertyId);
    if (!raw) throw new RepositoryError(`Objekt ${propertyId} nicht gefunden`);
    return parseOrThrow(propertySchema, raw, 'Objekt');
  }

  return {
    // ----- properties -----
    async listProperties(): Promise<Property[]> {
      const all = await db.properties.toArray();
      return all
        .map((p) => parseOrThrow(propertySchema, p, 'Objekt'))
        .sort((a, b) => a.name.localeCompare(b.name, 'de'));
    },

    getProperty: requireProperty,

    async saveProperty(input: unknown): Promise<Property> {
      const property = parseOrThrow(propertySchema, input, 'Objekt');
      // Removing a unit that still has tenancies would orphan them.
      const tenancies = await db.tenancies.where('propertyId').equals(property.id).toArray();
      const unitIds = new Set(property.units.map((u) => u.id));
      const orphan = tenancies.find((t) => !unitIds.has(t.data.unitId));
      if (orphan) {
        const stored = await db.properties.get(property.id);
        const label = stored?.units.find((u) => u.id === orphan.data.unitId)?.label;
        throw new RepositoryError(
          `Die Einheit „${label ?? orphan.data.unitId}“ hat noch Mietverhältnisse und kann nicht entfernt werden. Bitte zuerst die Mietverhältnisse löschen.`,
        );
      }
      await db.properties.put(property);
      return property;
    },

    /** Deletes the property with all its tenancies and statements. */
    async deleteProperty(propertyId: string): Promise<void> {
      await db.transaction('rw', db.properties, db.tenancies, db.statements, async () => {
        await db.tenancies.where('propertyId').equals(propertyId).delete();
        await db.statements.where('propertyId').equals(propertyId).delete();
        await db.properties.delete(propertyId);
      });
    },

    // ----- tenancies -----
    async listTenancies(propertyId: string): Promise<Tenancy[]> {
      const records = await db.tenancies.where('propertyId').equals(propertyId).toArray();
      return records
        .map((r) => parseOrThrow(tenancySchema, r.data, 'Mietverhältnis'))
        .sort((a, b) =>
          a.start < b.start ? -1 : a.start > b.start ? 1 : a.id.localeCompare(b.id),
        );
    },

    async saveTenancy(propertyId: string, input: unknown): Promise<Tenancy> {
      const tenancy = parseOrThrow(tenancySchema, input, 'Mietverhältnis');
      const property = await requireProperty(propertyId);
      if (!property.units.some((u) => u.id === tenancy.unitId)) {
        throw new RepositoryError(`Einheit ${tenancy.unitId} gehört nicht zu diesem Objekt`);
      }
      const existing = await db.tenancies.get(tenancy.id);
      if (existing && existing.propertyId !== propertyId) {
        throw new RepositoryError('Mietverhältnis gehört zu einem anderen Objekt');
      }
      // Two tenancies in the same unit at the same time would make every statement fail (T-42a).
      const siblings = await db.tenancies.where('propertyId').equals(propertyId).toArray();
      const openEnd = isoDate(MAX_SUPPORTED_DATE);
      const range = (t: Tenancy) => ({ start: t.start, end: t.end ?? openEnd });
      for (const sibling of siblings) {
        const other = sibling.data;
        if (other.id === tenancy.id || other.unitId !== tenancy.unitId) continue;
        const clash = overlap(range(tenancy), range(other));
        if (clash) {
          const until = other.end === null ? 'unbefristet' : `bis ${formatGermanDate(other.end)}`;
          throw new RepositoryError(
            `Überschneidung mit dem Mietverhältnis von ${other.tenantNames.join(', ')} (ab ${formatGermanDate(other.start)}, ${until}). In einer Einheit kann zur gleichen Zeit nur ein Mietverhältnis bestehen.`,
          );
        }
      }
      await db.tenancies.put({ id: tenancy.id, propertyId, data: tenancy });
      return tenancy;
    },

    async deleteTenancy(tenancyId: string): Promise<void> {
      await db.tenancies.delete(tenancyId);
    },

    // ----- backup (T-49.14) -----
    /** All stored data as a validated backup. `today` comes from the UI (no clock in storage). */
    exportBackup(today: IsoDate): Promise<Backup> {
      return exportBackup(db, today);
    },

    /** Replaces ALL stored data with the backup. The UI must have asked the user first. */
    importBackupReplacingAll(backup: Backup): Promise<void> {
      return importBackupReplacingAll(db, backup);
    },

    // ----- statements -----
    async listStatements(propertyId: string): Promise<StatementDraft[]> {
      const records = await db.statements.where('propertyId').equals(propertyId).toArray();
      return records
        .map((r) => parseOrThrow(statementDraftSchema, r.data, 'Abrechnung'))
        .sort((a, b) =>
          a.period.start < b.period.start ? 1 : a.period.start > b.period.start ? -1 : 0,
        );
    },

    async getStatement(statementId: string): Promise<StatementDraft> {
      const record = await db.statements.get(statementId);
      if (!record) throw new RepositoryError(`Abrechnung ${statementId} nicht gefunden`);
      return parseOrThrow(statementDraftSchema, record.data, 'Abrechnung');
    },

    async saveStatement(input: unknown): Promise<StatementDraft> {
      const parsed = parseOrThrow(statementDraftSchema, input, 'Abrechnung');
      const property = await requireProperty(parsed.propertyId);
      const existing = await db.statements.get(parsed.id);
      if (existing?.data.status === 'final') {
        throw new RepositoryError('Eine abgeschlossene Abrechnung kann nicht mehr geändert werden');
      }
      // Finalising freezes the data the statement was computed from (T-49.1). A snapshot passed in
      // by the caller is never trusted.
      const withoutSnapshot: StatementDraft = { ...parsed };
      delete withoutSnapshot.snapshot;
      const draft: StatementDraft =
        parsed.status === 'final'
          ? {
              ...withoutSnapshot,
              snapshot: { property, tenancies: await this.listTenancies(parsed.propertyId) },
            }
          : withoutSnapshot;
      await db.statements.put({ id: draft.id, propertyId: draft.propertyId, data: draft });
      return draft;
    },

    /**
     * Letter date and letter texts (T-54.3, review H3). They change no number, so they may be edited
     * after finalising too: a landlord who finalises today and sends next week needs the right date.
     * Everything else of a final statement, including its snapshot, stays untouched.
     */
    async saveLetter(
      statementId: string,
      letterInput: Pick<StatementDraft, 'statementDate' | 'letter'>,
    ): Promise<StatementDraft> {
      const current = await this.getStatement(statementId);
      const next: StatementDraft = { ...current };
      if (letterInput.statementDate === undefined) delete next.statementDate;
      else next.statementDate = letterInput.statementDate;
      if (letterInput.letter === undefined) delete next.letter;
      else next.letter = letterInput.letter;
      const parsed = parseOrThrow(statementDraftSchema, next, 'Abrechnung');
      await db.statements.put({ id: parsed.id, propertyId: parsed.propertyId, data: parsed });
      return parsed;
    },

    /**
     * Draft statements that refer to a tenancy by id (amounts per tenant, readings, advances
     * received). Deleting the tenancy would leave those entries dangling (T-49.2). Final statements
     * are not listed: they are computed from their snapshot and are not affected.
     */
    async draftsReferencingTenancy(
      propertyId: string,
      tenancyId: string,
    ): Promise<StatementDraft[]> {
      const refersTo = (draft: StatementDraft) =>
        draft.advancesReceived?.[tenancyId] !== undefined ||
        draft.costItems.some((item) => {
          const key = item.key;
          const parties =
            key.type === 'fixedAmounts'
              ? key.amounts.map((a) => a.party)
              : key.type === 'consumptionByParty'
                ? key.readings.map((r) => r.party)
                : [];
          return parties.some((p) => p.kind === 'tenancy' && p.tenancyId === tenancyId);
        });
      return (await this.listStatements(propertyId)).filter(
        (s) => s.status !== 'final' && refersTo(s),
      );
    },

    /** Deletes a draft. Final statements are records of what was sent and cannot be deleted. */
    async deleteStatement(statementId: string): Promise<void> {
      const existing = await db.statements.get(statementId);
      if (existing?.data.status === 'final') {
        throw new RepositoryError('Eine abgeschlossene Abrechnung kann nicht gelöscht werden');
      }
      await db.statements.delete(statementId);
    },

    /**
     * The statement with the property and tenancies it is computed from: the frozen snapshot for a
     * final statement, the current data for a draft.
     */
    async loadStatementContext(
      statementId: string,
    ): Promise<{ draft: StatementDraft; property: Property; tenancies: Tenancy[] }> {
      const draft = await this.getStatement(statementId);
      if (draft.snapshot) {
        return { draft, property: draft.snapshot.property, tenancies: draft.snapshot.tenancies };
      }
      return {
        draft,
        property: await requireProperty(draft.propertyId),
        tenancies: await this.listTenancies(draft.propertyId),
      };
    },

    /** Everything core needs to compute one statement. */
    async loadStatementInput(statementId: string): Promise<StatementInput> {
      const { draft, property, tenancies } = await this.loadStatementContext(statementId);
      return {
        property,
        period: draft.period,
        tenancies,
        costItems: draft.costItems,
        ...(draft.advancesReceived === undefined
          ? {}
          : { advancesReceived: draft.advancesReceived }),
      };
    },
  };
}

export type Repository = ReturnType<typeof createRepository>;
