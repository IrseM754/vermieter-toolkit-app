import { isoDate } from '../core/dates';
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { computeStatement } from '../core/statement';
import { VermieterDb } from './db';
import { createRepository, RepositoryError, type Repository } from './repository';

const property = {
  id: 'p1',
  name: 'Musterhaus',
  street: 'Musterstraße 1',
  zip: '12345',
  city: 'Musterstadt',
  units: [
    { id: 'u1', label: 'EG', areaCentiM2: 6000 },
    { id: 'u2', label: 'OG', areaCentiM2: 4000 },
  ],
};

const tenancy = (id: string, unitId: string, start = '2020-01-01') => ({
  id,
  unitId,
  tenantNames: ['Erika Mustermann'],
  start,
  end: null,
  personCounts: [{ from: start, persons: 1 }],
  advancePayments: [{ from: start, monthly: 10000 }],
});

const draft = {
  id: 's2025',
  propertyId: 'p1',
  title: 'Abrechnung 2025',
  period: { start: '2025-01-01', end: '2025-12-31' },
  costItems: [
    {
      id: 'c1',
      category: 'grundsteuer',
      label: 'Grundsteuer',
      amount: 100000,
      key: { type: 'area' },
      agreedInLease: true,
    },
  ],
  status: 'draft' as const,
};

let db: VermieterDb;
let repo: Repository;
let counter = 0;

beforeEach(() => {
  counter += 1;
  db = new VermieterDb(`test-db-${String(counter)}`);
  repo = createRepository(db);
});

afterEach(async () => {
  await db.delete();
});

describe('properties', () => {
  it('saves, lists and reads back', async () => {
    await repo.saveProperty(property);
    await repo.saveProperty({ ...property, id: 'p0', name: 'Altbau' });
    expect((await repo.listProperties()).map((p) => p.name)).toEqual(['Altbau', 'Musterhaus']);
    expect(await repo.getProperty('p1')).toEqual(property);
  });

  it('rejects invalid input and unknown ids', async () => {
    await expect(repo.saveProperty({ ...property, units: [] })).rejects.toThrow(RepositoryError);
    await expect(repo.getProperty('nope')).rejects.toThrow(RepositoryError);
  });

  it('refuses to remove a unit that still has tenancies', async () => {
    await repo.saveProperty(property);
    await repo.saveTenancy('p1', tenancy('t2', 'u2'));
    await expect(repo.saveProperty({ ...property, units: [property.units[0]] })).rejects.toThrow(
      /Die Einheit „OG“ hat noch Mietverhältnisse/,
    );
  });

  it('delete cascades to tenancies and statements', async () => {
    await repo.saveProperty(property);
    await repo.saveTenancy('p1', tenancy('t1', 'u1'));
    await repo.saveStatement(draft);
    await repo.deleteProperty('p1');
    expect(await db.tenancies.count()).toBe(0);
    expect(await db.statements.count()).toBe(0);
    expect(await repo.listProperties()).toEqual([]);
  });

  it('surfaces corrupted records on read', async () => {
    await db.properties.put({
      ...property,
      units: [{ id: 'u1', label: 'EG', areaCentiM2: -5 }],
    } as never);
    await expect(repo.listProperties()).rejects.toThrow(RepositoryError);
  });
});

describe('tenancies', () => {
  beforeEach(async () => {
    await repo.saveProperty(property);
  });

  it('saves and lists sorted by start date', async () => {
    await repo.saveTenancy('p1', tenancy('t2', 'u2', '2023-05-01'));
    await repo.saveTenancy('p1', tenancy('t1', 'u1', '2021-01-01'));
    expect((await repo.listTenancies('p1')).map((t) => t.id)).toEqual(['t1', 't2']);
  });

  it('rejects a unit of another property and an unknown property', async () => {
    await expect(repo.saveTenancy('p1', tenancy('t9', 'ghost'))).rejects.toThrow(RepositoryError);
    await expect(repo.saveTenancy('nope', tenancy('t9', 'u1'))).rejects.toThrow(RepositoryError);
  });

  it('rejects overlapping tenancies in the same unit, allows back-to-back ones (T-42a)', async () => {
    await repo.saveProperty(property);
    await repo.saveTenancy('p1', { ...tenancy('a', 'u1'), end: '2024-06-30' });
    await expect(repo.saveTenancy('p1', tenancy('b', 'u1', '2024-06-30'))).rejects.toThrow(
      /Überschneidung mit dem Mietverhältnis von Erika Mustermann \(ab 01\.01\.2020, bis 30\.06\.2024\)/,
    );
    await repo.saveTenancy('p1', tenancy('b', 'u1', '2024-07-01')); // starts the day after
    await repo.saveTenancy('p1', tenancy('c', 'u2', '2024-01-01')); // other unit
    // Editing a tenancy does not clash with itself
    await repo.saveTenancy('p1', { ...tenancy('a', 'u1'), end: '2024-05-31' });
    expect((await repo.listTenancies('p1')).map((t) => t.id).sort()).toEqual(['a', 'b', 'c']);
  });

  it('rejects moving a tenancy to another property', async () => {
    await repo.saveProperty({ ...property, id: 'p2' });
    await repo.saveTenancy('p1', tenancy('t1', 'u1'));
    await expect(repo.saveTenancy('p2', tenancy('t1', 'u1'))).rejects.toThrow(/anderen Objekt/);
  });

  it('deletes', async () => {
    await repo.saveTenancy('p1', tenancy('t1', 'u1'));
    await repo.deleteTenancy('t1');
    expect(await repo.listTenancies('p1')).toEqual([]);
  });
});

describe('statements', () => {
  beforeEach(async () => {
    await repo.saveProperty(property);
    await repo.saveTenancy('p1', tenancy('t1', 'u1'));
    await repo.saveTenancy('p1', tenancy('t2', 'u2'));
  });

  it('saves, lists newest first and loads a computable StatementInput', async () => {
    await repo.saveStatement(draft);
    await repo.saveStatement({
      ...draft,
      id: 's2024',
      period: { start: '2024-01-01', end: '2024-12-31' },
    });
    expect((await repo.listStatements('p1')).map((s) => s.id)).toEqual(['s2025', 's2024']);

    const input = await repo.loadStatementInput('s2025');
    const result = computeStatement(input);
    expect(result.ok && result.tenancies.map((t) => t.totalShare)).toEqual([60000, 40000]);
  });

  it('a final statement cannot be changed', async () => {
    await repo.saveStatement({ ...draft, status: 'final', finalizedOn: '2026-02-01' });
    await expect(repo.saveStatement({ ...draft, title: 'geändert' })).rejects.toThrow(
      /abgeschlossene/,
    );
    expect((await repo.getStatement('s2025')).title).toBe('Abrechnung 2025');
  });

  it('letter date and texts can be changed after finalising, nothing else (T-54.3)', async () => {
    const final = await repo.saveStatement({
      ...draft,
      status: 'final',
      finalizedOn: '2026-02-01',
      statementDate: '2026-02-01',
    });
    const letter = {
      intro: 'Hallo',
      closing: 'Gruß',
      householdServices: false,
      objectionNote: true,
    };
    const saved = await repo.saveLetter('s2025', { statementDate: isoDate('2026-02-10'), letter });
    expect(saved).toEqual({ ...final, statementDate: '2026-02-10', letter });
    expect(await repo.getStatement('s2025')).toEqual(saved);
    await expect(
      repo.saveLetter('s2025', {
        statementDate: isoDate('2026-02-10'),
        letter: { ...letter, intro: 'x'.repeat(3000) },
      }),
    ).rejects.toThrow();
    expect(await repo.getStatement('s2025')).toEqual(saved);
  });

  it('a final statement is computed from the snapshot taken when it was finalised (T-49.1)', async () => {
    await repo.saveStatement(draft);
    const before = computeStatement(await repo.loadStatementInput('s2025'));
    const saved = await repo.saveStatement({
      ...draft,
      status: 'final',
      finalizedOn: '2026-02-01',
    });
    expect(saved.snapshot?.tenancies.length).toBeGreaterThan(0);

    // Later edits: a unit gets bigger, one tenancy is deleted.
    const property = (await repo.listProperties())[0];
    if (!property) throw new Error('missing');
    await repo.saveProperty({
      ...property,
      units: property.units.map((u, i) => (i === 0 ? { ...u, areaCentiM2: u.areaCentiM2 * 3 } : u)),
    });
    const tenancies = await repo.listTenancies('p1');
    const last = tenancies.at(-1);
    if (!last) throw new Error('missing');
    await repo.deleteTenancy(last.id);

    expect(computeStatement(await repo.loadStatementInput('s2025'))).toEqual(before);
    const context = await repo.loadStatementContext('s2025');
    expect(context.tenancies).toHaveLength(tenancies.length);
  });

  it('lists drafts that refer to a tenancy, not final ones (T-49.2)', async () => {
    const tenancies = await repo.listTenancies('p1');
    const first = tenancies[0];
    const second = tenancies[1];
    if (!first || !second) throw new Error('need two tenancies');
    const heating = {
      id: 'h1',
      category: 'heizung',
      label: 'Heizung',
      amount: 1000,
      key: {
        type: 'fixedAmounts',
        amounts: [
          { party: { kind: 'tenancy', tenancyId: first.id }, amount: 600 },
          { party: { kind: 'tenancy', tenancyId: second.id }, amount: 400 },
        ],
      },
      agreedInLease: true,
    };
    await repo.saveStatement({ ...draft, costItems: [...draft.costItems, heating] });
    await repo.saveStatement({
      ...draft,
      id: 'sAdv',
      period: { start: '2024-01-01', end: '2024-12-31' },
      advancesReceived: { [second.id]: 100 },
    });
    await repo.saveStatement({
      ...draft,
      id: 'sFinal',
      period: { start: '2023-01-01', end: '2023-12-31' },
      costItems: [...draft.costItems, heating],
      status: 'final',
    });
    expect((await repo.draftsReferencingTenancy('p1', first.id)).map((s) => s.id)).toEqual([
      's2025',
    ]);
    expect((await repo.draftsReferencingTenancy('p1', second.id)).map((s) => s.id)).toEqual([
      's2025',
      'sAdv',
    ]);
    expect(await repo.draftsReferencingTenancy('p1', 'unknown')).toEqual([]);
  });

  it('exports and re-imports all data through the repository (T-49.14)', async () => {
    await repo.saveStatement(draft);
    const backup = await repo.exportBackup(isoDate('2026-03-01'));
    expect(backup.exportedOn).toBe('2026-03-01');
    expect(backup.statements.map((s) => s.id)).toEqual(['s2025']);
    await repo.deleteProperty('p1');
    expect(await repo.listProperties()).toEqual([]);
    await repo.importBackupReplacingAll(backup);
    expect((await repo.listProperties()).map((p) => p.id)).toEqual(['p1']);
    expect(await repo.exportBackup(isoDate('2026-03-01'))).toEqual(backup);
  });

  it('deletes drafts but never final statements (T-49.15)', async () => {
    await repo.saveStatement(draft);
    await repo.deleteStatement('s2025');
    expect(await repo.listStatements('p1')).toEqual([]);
    await repo.saveStatement({ ...draft, status: 'final' });
    await expect(repo.deleteStatement('s2025')).rejects.toThrow(/nicht gelöscht/);
    expect((await repo.listStatements('p1')).map((s) => s.id)).toEqual(['s2025']);
  });

  it('never trusts a snapshot passed in by the caller', async () => {
    const fake = {
      property: { ...(await repo.listProperties())[0], name: 'Gefälscht' },
      tenancies: [],
    };
    const savedDraft = await repo.saveStatement({ ...draft, snapshot: fake });
    expect(savedDraft.snapshot).toBeUndefined();
    const savedFinal = await repo.saveStatement({ ...draft, status: 'final', snapshot: fake });
    expect(savedFinal.snapshot?.property.name).not.toBe('Gefälscht');
  });

  it('rejects unknown property, invalid data and unknown ids', async () => {
    await expect(repo.saveStatement({ ...draft, propertyId: 'nope' })).rejects.toThrow(
      RepositoryError,
    );
    await expect(
      repo.saveStatement({ ...draft, period: { start: '2025-12-31', end: '2025-01-01' } }),
    ).rejects.toThrow(RepositoryError);
    await expect(repo.getStatement('nope')).rejects.toThrow(RepositoryError);
    await expect(repo.loadStatementInput('nope')).rejects.toThrow(RepositoryError);
  });

  it('deletes', async () => {
    await repo.saveStatement(draft);
    await repo.deleteStatement('s2025');
    expect(await repo.listStatements('p1')).toEqual([]);
  });
});
