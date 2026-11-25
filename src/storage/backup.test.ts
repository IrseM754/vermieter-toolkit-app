import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { isoDate } from '../core/dates';
import {
  BACKUP_FORMAT,
  backupFileName,
  exportBackup,
  importBackupReplacingAll,
  parseBackup,
  serializeBackup,
} from './backup';
import { VermieterDb } from './db';
import { createRepository } from './repository';

const today = isoDate('2026-11-25');

const property = {
  id: 'p1',
  name: 'Musterhaus',
  street: 'Musterstraße 1',
  zip: '12345',
  city: 'Musterstadt',
  units: [
    { id: 'u1', label: 'EG', areaCentiM2: 6000 },
    { id: 'u2', label: 'OG', areaCentiM2: 4000, mea: 400 },
  ],
};
const tenancy = {
  id: 't1',
  unitId: 'u1',
  tenantNames: ['Erika Mustermann', 'Max Mustermann'],
  start: '2020-01-01',
  end: null,
  personCounts: [
    { from: '2020-01-01', persons: 2 },
    { from: '2024-06-01', persons: 3 },
  ],
  advancePayments: [{ from: '2020-01-01', monthly: 12000 }],
  advancesReceivedOverride: 140000,
};
const draft = {
  id: 's1',
  propertyId: 'p1',
  title: 'Abrechnung 2025',
  period: { start: '2025-01-01', end: '2025-12-31' },
  costItems: [
    {
      id: 'c1',
      category: 'heizung',
      label: 'Heizung',
      amount: 50000,
      key: {
        type: 'fixedAmounts',
        amounts: [
          { party: { kind: 'tenancy', tenancyId: 't1' }, amount: 40000 },
          { party: { kind: 'landlord' }, amount: 10000 },
        ],
      },
      agreedInLease: true,
      consumptionSharePercent: 70,
      householdServicesLabour: 1200,
      note: 'lt. Abrechnungsdienst',
    },
  ],
  status: 'draft' as const,
};

let counter = 0;
let db: VermieterDb;

beforeEach(async () => {
  counter += 1;
  db = new VermieterDb(`backup-db-${String(counter)}`);
  const repo = createRepository(db);
  await repo.saveProperty(property);
  await repo.saveTenancy('p1', tenancy);
  await repo.saveStatement(draft);
});

afterEach(async () => {
  await db.delete();
});

describe('backup round trip', () => {
  it('export → serialize → parse → import into an empty DB → export gives the same backup', async () => {
    const backup = await exportBackup(db, today);
    expect(backup.format).toBe(BACKUP_FORMAT);
    const text = serializeBackup(backup);

    const parsed = parseBackup(text);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const target = new VermieterDb(`backup-target-${String(counter)}`);
    try {
      await importBackupReplacingAll(target, parsed.backup);
      expect(await exportBackup(target, today)).toEqual(backup);
      expect(await createRepository(target).getStatement('s1')).toEqual(draft);
    } finally {
      await target.delete();
    }
  });

  it('import replaces existing data', async () => {
    const backup = await exportBackup(db, today);
    const repo = createRepository(db);
    await repo.saveProperty({ ...property, id: 'p-extra', name: 'Extra' });
    await importBackupReplacingAll(db, backup);
    expect((await repo.listProperties()).map((p) => p.id)).toEqual(['p1']);
  });

  it('suggests a file name with the date', () => {
    expect(backupFileName(today)).toBe('vermieter-toolkit-backup-2026-11-25.json');
  });
});

describe('parseBackup rejects bad files without touching anything', () => {
  it.each([
    ['not JSON', '{oops', 'keine gültige JSON'],
    ['other JSON', '{"hello":1}', 'keine Sicherung'],
    ['null', 'null', 'keine Sicherung'],
  ])('%s', (_name, text, message) => {
    const result = parseBackup(text);
    expect(result.ok).toBe(false);
    expect(!result.ok && result.errors[0]).toContain(message);
  });

  it('a newer format version', async () => {
    const backup = { ...(await exportBackup(db, today)), version: 99 };
    const result = parseBackup(JSON.stringify(backup));
    expect(!result.ok && result.errors[0]).toContain('neueren Programmversion');
  });

  it('schema errors with a path', async () => {
    const backup = await exportBackup(db, today);
    const broken = JSON.parse(serializeBackup(backup)) as {
      properties: { units: { areaCentiM2: number }[] }[];
    };
    (broken.properties[0] as { units: { areaCentiM2: number }[] }).units[0] = {
      areaCentiM2: -1,
    } as never;
    const result = parseBackup(JSON.stringify(broken));
    expect(result.ok).toBe(false);
    expect(!result.ok && result.errors.join(' ')).toContain('properties.0.units.0');
  });

  it('referential errors (unknown unit / property, duplicates)', async () => {
    const backup = await exportBackup(db, today);
    const bad = {
      ...backup,
      properties: [...backup.properties, backup.properties[0]],
      tenancies: [
        ...backup.tenancies,
        { propertyId: 'p1', tenancy: { ...tenancy, id: 't2', unitId: 'ghost' } },
        { propertyId: 'nope', tenancy: { ...tenancy, id: 't3' } },
        backup.tenancies[0],
      ],
      statements: [
        ...backup.statements,
        { ...draft, id: 's2', propertyId: 'nope' },
        backup.statements[0],
      ],
    };
    const result = parseBackup(JSON.stringify(bad));
    expect(result.ok).toBe(false);
    const all = !result.ok ? result.errors.join(' | ') : '';
    expect(all).toContain('Doppelte Objekt-IDs');
    expect(all).toContain('unbekannte Einheit');
    expect(all).toContain('t3 verweist auf ein unbekanntes Objekt');
    expect(all).toContain('Doppelte Mietverhältnis-ID t1');
    expect(all).toContain('s2 verweist auf ein unbekanntes Objekt');
    expect(all).toContain('Doppelte Abrechnungs-ID s1');
  });

  it('importBackupReplacingAll refuses inconsistent data even if called directly', async () => {
    const backup = await exportBackup(db, today);
    const bad = {
      ...backup,
      tenancies: [{ propertyId: 'nope', tenancy: backup.tenancies[0]?.tenancy }],
    } as never;
    await expect(importBackupReplacingAll(db, bad)).rejects.toThrow(/unbekanntes Objekt/);
    expect(await db.tenancies.count()).toBe(1); // unchanged
  });
});
