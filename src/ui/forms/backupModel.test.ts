import { describe, expect, it } from 'vitest';
import { createSampleBackup } from '../../storage/sampleData';
import { backupSummary } from './backupModel';

describe('backup summary (T-49.14)', () => {
  it('says what the backup contains', () => {
    const backup = createSampleBackup(2025);
    expect(backupSummary(backup)).toBe(
      `Sicherung vom 15.01.2026: 1 Objekt, ${String(backup.tenancies.length)} Mietverhältnisse, ${String(backup.statements.length)} ${backup.statements.length === 1 ? 'Abrechnung' : 'Abrechnungen'}.`,
    );
  });

  it('uses singular and plural correctly for empty and single items', () => {
    const backup = { ...createSampleBackup(2025), properties: [], tenancies: [], statements: [] };
    expect(backupSummary(backup)).toBe(
      'Sicherung vom 15.01.2026: 0 Objekte, 0 Mietverhältnisse, 0 Abrechnungen.',
    );
  });
});
