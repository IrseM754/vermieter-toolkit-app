/**
 * Datensicherung page (T-49.14): what a backup contains, in German, so the user knows what an
 * import would replace. Pure.
 */
import { formatGermanDate } from '../../core/dates';
import type { Backup } from '../../storage/backup';

const count = (n: number, one: string, many: string) => `${String(n)} ${n === 1 ? one : many}`;

export function backupSummary(backup: Backup): string {
  return [
    `Sicherung vom ${formatGermanDate(backup.exportedOn)}:`,
    count(backup.properties.length, 'Objekt', 'Objekte') + ',',
    count(backup.tenancies.length, 'Mietverhältnis', 'Mietverhältnisse') + ',',
    count(backup.statements.length, 'Abrechnung', 'Abrechnungen') + '.',
  ].join(' ');
}
