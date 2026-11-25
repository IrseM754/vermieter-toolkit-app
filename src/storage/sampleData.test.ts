import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { isoDate } from '../core/dates';
import { computeStatement } from '../core/statement';
import { canFinalize, validateStatement } from '../core/validation';
import { importBackupReplacingAll, parseBackup, serializeBackup } from './backup';
import { VermieterDb } from './db';
import { createRepository } from './repository';
import { createSampleBackup, SAMPLE_PROPERTY_ID } from './sampleData';

describe('sample data', () => {
  const backup = createSampleBackup(2025);

  it('is a valid backup and deterministic', () => {
    expect(parseBackup(serializeBackup(backup)).ok).toBe(true);
    expect(createSampleBackup(2025)).toEqual(backup);
  });

  it('computes and validates without errors, with a tenant change and a vacancy month', async () => {
    const db = new VermieterDb('sample-db');
    try {
      await importBackupReplacingAll(db, backup);
      const input = await createRepository(db).loadStatementInput('demo-abrechnung-2025');
      const result = computeStatement(input);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.tenancies).toHaveLength(4);
      // August is vacant in the OG unit → landlord carries a share
      expect(
        result.segments.some(
          (s) => s.unitId === 'demo-og' && s.party.kind === 'landlord' && s.start === '2025-08-01',
        ),
      ).toBe(true);
      // the non-allocatable repair is excluded
      expect(result.items.find((i) => i.item.id === 'demo-c-reparatur')?.included).toBe(false);

      const issues = validateStatement(input, { today: isoDate('2026-02-01') });
      expect(canFinalize(issues)).toBe(true);
    } finally {
      await db.delete();
    }
  });

  it('only uses fake names and the fake address', () => {
    const text = serializeBackup(backup);
    expect(text).toContain('Musterstraße 1');
    expect(backup.properties[0]?.id).toBe(SAMPLE_PROPERTY_ID);
    for (const { tenancy } of backup.tenancies) {
      for (const name of tenancy.tenantNames) {
        expect([
          'Erika Mustermann',
          'Max Mustermann',
          'Lieschen Müller',
          'Otto Normalverbraucher',
          'Hans Beispiel',
        ]).toContain(name);
      }
    }
  });

  it('works for other years, including leap years', () => {
    for (const year of [2024, 2026, 2028]) {
      const b = createSampleBackup(year);
      const s = b.statements[0];
      expect(s?.period).toEqual({ start: `${String(year)}-01-01`, end: `${String(year)}-12-31` });
    }
  });
});
