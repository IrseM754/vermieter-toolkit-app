/**
 * IndexedDB schema via Dexie (T-30). Data never leaves the browser (CLAUDE.md §6).
 *
 * Records wrap the core domain objects so the core types stay free of storage concerns:
 *   properties:  Property (units embedded)
 *   tenancies:   { id, propertyId, data: Tenancy }
 *   statements:  { id, propertyId, data: StatementDraft }
 *
 * Migrations: never change an existing version's stores(); add a new `this.version(n + 1)` with
 * the new stores and an `.upgrade()` that transforms the data, and bump DB_SCHEMA_VERSION.
 */
import Dexie, { type EntityTable } from 'dexie';
import type { Property, Tenancy } from '../core/domain';
import type { StatementDraft } from './schema';

export const DB_NAME = 'vermieter-toolkit';
export const DB_SCHEMA_VERSION = 1;

export interface TenancyRecord {
  id: string;
  propertyId: string;
  data: Tenancy;
}

export interface StatementRecord {
  id: string;
  propertyId: string;
  data: StatementDraft;
}

export class VermieterDb extends Dexie {
  properties!: EntityTable<Property, 'id'>;
  tenancies!: EntityTable<TenancyRecord, 'id'>;
  statements!: EntityTable<StatementRecord, 'id'>;

  constructor(name: string = DB_NAME) {
    super(name);
    this.version(1).stores({
      properties: 'id',
      tenancies: 'id, propertyId',
      statements: 'id, propertyId',
    });
  }
}
