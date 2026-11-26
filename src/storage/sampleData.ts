/**
 * Sample data for demo mode (T-32): a clearly fake building "Musterstraße 1" with 3 units, one
 * tenant change with a vacancy month, realistic yearly costs, a provider heating result and one
 * non-allocatable repair. Deterministic — no randomness, no clock: the year is a parameter.
 * All names and addresses are fake (CLAUDE.md §7).
 */
import { BETRKV_CATEGORIES } from '../core/legal/constants';
import { BACKUP_FORMAT, BACKUP_VERSION, backupSchema, type Backup } from './backup';
import { RepositoryError, type Repository } from './repository';

/** The demo leases pass on every § 2 BetrKV category (as a lease referring to the BetrKV does). */
const DEMO_LEASE_CATEGORIES = BETRKV_CATEGORIES.map((c) => c.key);

export const SAMPLE_PROPERTY_ID = 'demo-musterstrasse-1';

export function createSampleBackup(year: number): Backup {
  const y = String(year);
  const prev = String(year - 1);
  return backupSchema.parse({
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedOn: `${String(year + 1)}-01-15`,
    properties: [
      {
        id: SAMPLE_PROPERTY_ID,
        name: 'Musterhaus (Demo)',
        street: 'Musterstraße 1',
        zip: '12345',
        city: 'Musterstadt',
        landlord: {
          name: 'Paula Beispiel',
          street: 'Beispielweg 2',
          zip: '54321',
          city: 'Beispielstadt',
        },
        units: [
          { id: 'demo-eg', label: 'Erdgeschoss', areaCentiM2: 6850 },
          { id: 'demo-og', label: '1. Obergeschoss', areaCentiM2: 7120 },
          { id: 'demo-dg', label: 'Dachgeschoss', areaCentiM2: 5230 },
        ],
      },
    ],
    tenancies: [
      {
        propertyId: SAMPLE_PROPERTY_ID,
        tenancy: {
          id: 'demo-t-eg',
          unitId: 'demo-eg',
          tenantNames: ['Erika Mustermann', 'Max Mustermann'],
          start: '2018-04-01',
          end: null,
          agreedCategories: DEMO_LEASE_CATEGORIES,
          personCounts: [
            { from: '2018-04-01', persons: 2 },
            { from: `${y}-05-01`, persons: 3 },
          ],
          advancePayments: [
            { from: '2018-04-01', monthly: 19000 },
            { from: `${prev}-03-01`, monthly: 21000 },
          ],
        },
      },
      {
        propertyId: SAMPLE_PROPERTY_ID,
        tenancy: {
          id: 'demo-t-og-alt',
          unitId: 'demo-og',
          tenantNames: ['Lieschen Müller'],
          start: '2015-09-01',
          end: `${y}-07-31`,
          agreedCategories: DEMO_LEASE_CATEGORIES,
          personCounts: [{ from: '2015-09-01', persons: 1 }],
          advancePayments: [{ from: '2015-09-01', monthly: 17000 }],
        },
      },
      {
        propertyId: SAMPLE_PROPERTY_ID,
        tenancy: {
          id: 'demo-t-og-neu',
          unitId: 'demo-og',
          tenantNames: ['Otto Normalverbraucher'],
          start: `${y}-09-01`,
          end: null,
          agreedCategories: DEMO_LEASE_CATEGORIES,
          personCounts: [{ from: `${y}-09-01`, persons: 2 }],
          advancePayments: [{ from: `${y}-09-01`, monthly: 20000 }],
        },
      },
      {
        propertyId: SAMPLE_PROPERTY_ID,
        tenancy: {
          id: 'demo-t-dg',
          unitId: 'demo-dg',
          tenantNames: ['Hans Beispiel'],
          start: '2021-01-01',
          end: null,
          agreedCategories: DEMO_LEASE_CATEGORIES,
          personCounts: [{ from: '2021-01-01', persons: 1 }],
          advancePayments: [{ from: '2021-01-01', monthly: 13000 }],
        },
      },
    ],
    statements: [
      {
        id: `demo-abrechnung-${y}`,
        propertyId: SAMPLE_PROPERTY_ID,
        title: `Betriebskostenabrechnung ${y} (Demo)`,
        period: { start: `${y}-01-01`, end: `${y}-12-31` },
        status: 'draft',
        costItems: [
          {
            id: 'demo-c-grundsteuer',
            category: 'grundsteuer',
            label: 'Grundsteuer',
            amount: 78040,
            key: { type: 'area' },
            agreedInLease: true,
          },
          {
            id: 'demo-c-wasser',
            category: 'wasserversorgung',
            label: 'Frischwasser',
            amount: 145212,
            key: { type: 'persons' },
            agreedInLease: true,
          },
          {
            id: 'demo-c-abwasser',
            category: 'entwaesserung',
            label: 'Schmutz- und Niederschlagswasser',
            amount: 112090,
            key: { type: 'persons' },
            agreedInLease: true,
          },
          {
            id: 'demo-c-muell',
            category: 'strassenreinigung_muell',
            label: 'Müllabfuhr und Straßenreinigung',
            amount: 69018,
            key: { type: 'units' },
            agreedInLease: true,
          },
          {
            id: 'demo-c-versicherung',
            category: 'versicherung',
            label: 'Wohngebäude- und Haftpflichtversicherung',
            amount: 124377,
            key: { type: 'area' },
            agreedInLease: true,
          },
          {
            id: 'demo-c-strom',
            category: 'beleuchtung',
            label: 'Allgemeinstrom (Treppenhaus, Keller)',
            amount: 18355,
            key: { type: 'units' },
            agreedInLease: true,
          },
          {
            id: 'demo-c-garten',
            category: 'gartenpflege',
            label: 'Gartenpflege',
            amount: 42000,
            key: { type: 'area' },
            agreedInLease: true,
            householdServicesLabour: 38000,
          },
          {
            id: 'demo-c-schornstein',
            category: 'schornsteinreinigung',
            label: 'Schornsteinfeger',
            amount: 9520,
            key: { type: 'units' },
            agreedInLease: true,
            householdServicesLabour: 9520,
          },
          {
            id: 'demo-c-heizung',
            category: 'heizung_warmwasser_verbunden',
            label: 'Heizung und Warmwasser (lt. Abrechnungsdienst)',
            amount: 486055,
            consumptionSharePercent: 70,
            key: {
              type: 'fixedAmounts',
              amounts: [
                { party: { kind: 'tenancy', tenancyId: 'demo-t-eg' }, amount: 182410 },
                { party: { kind: 'tenancy', tenancyId: 'demo-t-og-alt' }, amount: 98877 },
                { party: { kind: 'tenancy', tenancyId: 'demo-t-og-neu' }, amount: 61234 },
                { party: { kind: 'tenancy', tenancyId: 'demo-t-dg' }, amount: 121004 },
                { party: { kind: 'landlord' }, amount: 22530 },
              ],
            },
            agreedInLease: true,
          },
          {
            id: 'demo-c-reparatur',
            category: 'instandhaltung',
            label: 'Reparatur Dachrinne',
            amount: 35000,
            key: { type: 'area' },
            agreedInLease: false,
          },
        ],
      },
    ],
  });
}

/**
 * Demo mode (T-48): adds the sample building next to the user's own data (never replaces it) and
 * returns the id of the sample statement. Goes through the repository, so every record is
 * validated like user input. Remove it again with deleteProperty(SAMPLE_PROPERTY_ID).
 */
export async function addSampleData(repository: Repository, year: number): Promise<string> {
  const existing = await repository.listProperties();
  if (existing.some((p) => p.id === SAMPLE_PROPERTY_ID)) {
    throw new RepositoryError('Die Beispieldaten sind bereits geladen.');
  }
  const backup = createSampleBackup(year);
  for (const property of backup.properties) await repository.saveProperty(property);
  for (const { propertyId, tenancy } of backup.tenancies) {
    await repository.saveTenancy(propertyId, tenancy);
  }
  for (const statement of backup.statements) await repository.saveStatement(statement);
  return `demo-abrechnung-${String(year)}`;
}

export async function hasSampleData(repository: Repository): Promise<boolean> {
  return (await repository.listProperties()).some((p) => p.id === SAMPLE_PROPERTY_ID);
}
