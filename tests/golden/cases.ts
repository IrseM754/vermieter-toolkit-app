/**
 * Golden case INPUTS (hand-written, clearly fake data). Expected outputs are produced by the
 * independent reference implementation (tests/reference) and stored in tests/golden/*.json by
 * running:  UPDATE_GOLDEN=1 npx vitest run tests/golden
 * Never edit expected values in the JSON by hand without recording why.
 */
import type { RefInput } from '../reference/reference';

export interface GoldenCaseInput {
  name: string;
  description: string;
  input: RefInput & {
    property: {
      id: string;
      name: string;
      street: string;
      zip: string;
      city: string;
      meaTotal?: number;
      units: { id: string; label: string; areaCentiM2: number; mea?: number }[];
    };
    tenancies: (RefInput['tenancies'][number] & { tenantNames: string[] })[];
    costItems: (RefInput['costItems'][number] & { label: string })[];
  };
}

const property = (
  units: { id: string; areaCentiM2: number; mea?: number }[],
  meaTotal?: number,
) => ({
  id: 'p1',
  name: 'Musterhaus',
  street: 'Musterstraße 1',
  zip: '12345',
  city: 'Musterstadt',
  ...(meaTotal === undefined ? {} : { meaTotal }),
  units: units.map((u) => ({ label: `Wohnung ${u.id}`, ...u })),
});

const tenancy = (
  id: string,
  unitId: string,
  start: string,
  end: string | null,
  persons: { from: string; persons: number }[],
  advances: { from: string; monthly: number }[],
) => ({
  id,
  unitId,
  tenantNames: [`Erika Mustermann (${id})`],
  start,
  end,
  personCounts: persons,
  advancePayments: advances,
});

const item = (
  id: string,
  category: string,
  label: string,
  amount: number,
  key: RefInput['costItems'][number]['key'],
  agreedInLease = true,
) => ({ id, category, label, amount, key, agreedInLease });

const Y2025 = { start: '2025-01-01', end: '2025-12-31' };

export const GOLDEN_CASES: GoldenCaseInput[] = [
  {
    name: '01-single-unit',
    description: 'One unit, one tenant all year, two cost items by area, 12 equal advances.',
    input: {
      property: property([{ id: 'u1', areaCentiM2: 7250 }]),
      period: Y2025,
      tenancies: [
        tenancy(
          't1',
          'u1',
          '2021-04-01',
          null,
          [{ from: '2021-04-01', persons: 2 }],
          [{ from: '2021-04-01', monthly: 18000 }],
        ),
      ],
      costItems: [
        item('c1', 'grundsteuer', 'Grundsteuer', 41237, { type: 'area' }),
        item('c2', 'versicherung', 'Gebäudeversicherung', 87313, { type: 'area' }),
      ],
    },
  },
  {
    name: '02-three-units-by-area',
    description:
      'Three units with uneven areas, all let all year; amounts that do not divide evenly.',
    input: {
      property: property([
        { id: 'u1', areaCentiM2: 5432 },
        { id: 'u2', areaCentiM2: 6789 },
        { id: 'u3', areaCentiM2: 10111 },
      ]),
      period: Y2025,
      tenancies: [
        tenancy(
          't1',
          'u1',
          '2019-01-01',
          null,
          [{ from: '2019-01-01', persons: 1 }],
          [{ from: '2019-01-01', monthly: 12000 }],
        ),
        tenancy(
          't2',
          'u2',
          '2019-01-01',
          null,
          [{ from: '2019-01-01', persons: 2 }],
          [{ from: '2019-01-01', monthly: 15000 }],
        ),
        tenancy(
          't3',
          'u3',
          '2019-01-01',
          null,
          [{ from: '2019-01-01', persons: 4 }],
          [{ from: '2019-01-01', monthly: 22000 }],
        ),
      ],
      costItems: [
        item('c1', 'grundsteuer', 'Grundsteuer', 100001, { type: 'area' }),
        item('c2', 'wasserversorgung', 'Wasser', 233333, { type: 'area' }),
        item('c3', 'gebaeudereinigung', 'Treppenhausreinigung', 77777, { type: 'area' }),
      ],
    },
  },
  {
    name: '03-tenant-change-mid-year',
    description:
      'Unit u1: old tenant until 15.05., new tenant from 16.05.; u2 let all year. Area and units keys.',
    input: {
      property: property([
        { id: 'u1', areaCentiM2: 6000 },
        { id: 'u2', areaCentiM2: 4500 },
      ]),
      period: Y2025,
      tenancies: [
        tenancy(
          'old',
          'u1',
          '2018-03-01',
          '2025-05-15',
          [{ from: '2018-03-01', persons: 3 }],
          [{ from: '2018-03-01', monthly: 20000 }],
        ),
        tenancy(
          'new',
          'u1',
          '2025-05-16',
          null,
          [{ from: '2025-05-16', persons: 2 }],
          [{ from: '2025-05-16', monthly: 21000 }],
        ),
        tenancy(
          't2',
          'u2',
          '2020-01-01',
          null,
          [{ from: '2020-01-01', persons: 1 }],
          [{ from: '2020-01-01', monthly: 14000 }],
        ),
      ],
      costItems: [
        item('c1', 'grundsteuer', 'Grundsteuer', 95000, { type: 'area' }),
        item('c2', 'strassenreinigung_muell', 'Müllabfuhr', 64000, { type: 'units' }),
      ],
    },
  },
  {
    name: '04-vacancy-month',
    description:
      'u2 vacant in March (tenant moves out 28.02., next moves in 01.04.). Vacancy share stays with the landlord.',
    input: {
      property: property([
        { id: 'u1', areaCentiM2: 8000 },
        { id: 'u2', areaCentiM2: 5000 },
      ]),
      period: Y2025,
      tenancies: [
        tenancy(
          't1',
          'u1',
          '2020-01-01',
          null,
          [{ from: '2020-01-01', persons: 2 }],
          [{ from: '2020-01-01', monthly: 20000 }],
        ),
        tenancy(
          'a',
          'u2',
          '2022-01-01',
          '2025-02-28',
          [{ from: '2022-01-01', persons: 1 }],
          [{ from: '2022-01-01', monthly: 12000 }],
        ),
        tenancy(
          'b',
          'u2',
          '2025-04-01',
          null,
          [{ from: '2025-04-01', persons: 2 }],
          [{ from: '2025-04-01', monthly: 13000 }],
        ),
      ],
      costItems: [
        item('c1', 'versicherung', 'Versicherung', 130000, { type: 'area' }),
        item('c2', 'beleuchtung', 'Allgemeinstrom', 26000, { type: 'units' }),
      ],
    },
  },
  {
    name: '05-persons-key-with-change',
    description:
      'Persons key; tenant t1 goes from 1 to 3 persons on 01.07.; t2 has 2 persons all year.',
    input: {
      property: property([
        { id: 'u1', areaCentiM2: 7000 },
        { id: 'u2', areaCentiM2: 7000 },
      ]),
      period: Y2025,
      tenancies: [
        tenancy(
          't1',
          'u1',
          '2020-01-01',
          null,
          [
            { from: '2020-01-01', persons: 1 },
            { from: '2025-07-01', persons: 3 },
          ],
          [{ from: '2020-01-01', monthly: 16000 }],
        ),
        tenancy(
          't2',
          'u2',
          '2020-01-01',
          null,
          [{ from: '2020-01-01', persons: 2 }],
          [{ from: '2020-01-01', monthly: 16000 }],
        ),
      ],
      costItems: [
        item('c1', 'wasserversorgung', 'Kaltwasser', 120000, { type: 'persons' }),
        item('c2', 'strassenreinigung_muell', 'Müll', 48000, { type: 'persons' }),
      ],
    },
  },
  {
    name: '06-mea-key',
    description: 'WEG building, MEA key (300/450/250 of 1000), all let all year.',
    input: {
      property: property(
        [
          { id: 'u1', areaCentiM2: 5500, mea: 300 },
          { id: 'u2', areaCentiM2: 8000, mea: 450 },
          { id: 'u3', areaCentiM2: 4500, mea: 250 },
        ],
        1000,
      ),
      period: Y2025,
      tenancies: [
        tenancy(
          't1',
          'u1',
          '2020-01-01',
          null,
          [{ from: '2020-01-01', persons: 1 }],
          [{ from: '2020-01-01', monthly: 10000 }],
        ),
        tenancy(
          't2',
          'u2',
          '2020-01-01',
          null,
          [{ from: '2020-01-01', persons: 3 }],
          [{ from: '2020-01-01', monthly: 15000 }],
        ),
        tenancy(
          't3',
          'u3',
          '2020-01-01',
          null,
          [{ from: '2020-01-01', persons: 1 }],
          [{ from: '2020-01-01', monthly: 9000 }],
        ),
      ],
      costItems: [
        item('c1', 'versicherung', 'Gebäudeversicherung', 210001, { type: 'mea' }),
        item('c2', 'aufzug', 'Aufzug Wartung', 99999, { type: 'mea' }),
      ],
    },
  },
  {
    name: '07-direct-assignment',
    description:
      'Direct assignment of a garden cost to u1 (tenant change in u1 on 01.09.) plus a Verwalter fee (not allocatable).',
    input: {
      property: property([
        { id: 'u1', areaCentiM2: 9000 },
        { id: 'u2', areaCentiM2: 6000 },
      ]),
      period: Y2025,
      tenancies: [
        tenancy(
          'a',
          'u1',
          '2019-01-01',
          '2025-08-31',
          [{ from: '2019-01-01', persons: 4 }],
          [{ from: '2019-01-01', monthly: 25000 }],
        ),
        tenancy(
          'b',
          'u1',
          '2025-09-01',
          null,
          [{ from: '2025-09-01', persons: 3 }],
          [{ from: '2025-09-01', monthly: 26000 }],
        ),
        tenancy(
          't2',
          'u2',
          '2020-01-01',
          null,
          [{ from: '2020-01-01', persons: 2 }],
          [{ from: '2020-01-01', monthly: 15000 }],
        ),
      ],
      costItems: [
        item('c1', 'gartenpflege', 'Gartenpflege (nur EG-Garten)', 73000, {
          type: 'direct',
          unitId: 'u1',
        }),
        item('c2', 'verwaltung', 'Verwaltergebühr', 45000, { type: 'area' }),
        item('c3', 'sonstige', 'Dachrinnenreinigung', 12000, { type: 'area' }, false),
      ],
    },
  },
  {
    name: '08-heating-from-provider',
    description:
      'Heating result per tenant from the meter service; one tenant change and a vacancy share for the landlord; plus water by consumption.',
    input: {
      property: property([
        { id: 'u1', areaCentiM2: 6500 },
        { id: 'u2', areaCentiM2: 6500 },
      ]),
      period: Y2025,
      tenancies: [
        tenancy(
          't1',
          'u1',
          '2020-01-01',
          null,
          [{ from: '2020-01-01', persons: 2 }],
          [{ from: '2020-01-01', monthly: 22000 }],
        ),
        tenancy(
          'a',
          'u2',
          '2020-01-01',
          '2025-04-30',
          [{ from: '2020-01-01', persons: 1 }],
          [{ from: '2020-01-01', monthly: 18000 }],
        ),
        tenancy(
          'b',
          'u2',
          '2025-06-01',
          null,
          [{ from: '2025-06-01', persons: 2 }],
          [{ from: '2025-06-01', monthly: 19000 }],
        ),
      ],
      costItems: [
        item('c1', 'heizung', 'Heizung und Warmwasser (lt. Abrechnungsdienst)', 284512, {
          type: 'fixedAmounts',
          amounts: [
            { party: { kind: 'tenancy', tenancyId: 't1' }, amount: 141233 },
            { party: { kind: 'tenancy', tenancyId: 'a' }, amount: 61020 },
            { party: { kind: 'tenancy', tenancyId: 'b' }, amount: 70011 },
            { party: { kind: 'landlord' }, amount: 12248 },
          ],
        }),
        item('c2', 'wasserversorgung', 'Kaltwasser nach Zähler', 98765, {
          type: 'consumption',
          byUnit: { u1: 61, u2: 47 },
        }),
      ],
    },
  },
  {
    name: '09-advance-change-mid-year',
    description:
      'Advance raised from 140,00 to 165,00 € on 01.04. and again to 170,00 € on 15.10. (mid-month).',
    input: {
      property: property([{ id: 'u1', areaCentiM2: 7000 }]),
      period: Y2025,
      tenancies: [
        tenancy(
          't1',
          'u1',
          '2020-01-01',
          null,
          [{ from: '2020-01-01', persons: 2 }],
          [
            { from: '2020-01-01', monthly: 14000 },
            { from: '2025-04-01', monthly: 16500 },
            { from: '2025-10-15', monthly: 17000 },
          ],
        ),
      ],
      costItems: [item('c1', 'grundsteuer', 'Grundsteuer', 199999, { type: 'area' })],
    },
  },
  {
    name: '10-leap-year',
    description:
      'Calendar year 2024 (366 days): tenant change on 29.02.; mid-month move-in with pro-rata advances.',
    input: {
      property: property([
        { id: 'u1', areaCentiM2: 5000 },
        { id: 'u2', areaCentiM2: 3000 },
      ]),
      period: { start: '2024-01-01', end: '2024-12-31' },
      tenancies: [
        tenancy(
          'a',
          'u1',
          '2020-01-01',
          '2024-02-29',
          [{ from: '2020-01-01', persons: 1 }],
          [{ from: '2020-01-01', monthly: 9000 }],
        ),
        tenancy(
          'b',
          'u1',
          '2024-03-17',
          null,
          [{ from: '2024-03-17', persons: 2 }],
          [{ from: '2024-03-17', monthly: 9900 }],
        ),
        tenancy(
          't2',
          'u2',
          '2020-01-01',
          null,
          [{ from: '2020-01-01', persons: 1 }],
          [{ from: '2020-01-01', monthly: 7000 }],
        ),
      ],
      costItems: [
        item('c1', 'grundsteuer', 'Grundsteuer', 73200, { type: 'area' }),
        item('c2', 'hauswart', 'Hauswart', 36600, { type: 'units' }),
      ],
    },
  },
  {
    name: '11-heating-split-and-lease-categories',
    description:
      'Heating without provider statement: 70 % consumption / 30 % area (LR-07). The lease of tenant b ' +
      'passes on only Grundsteuer and Heizung, so the Hauswart share of b goes to the landlord (T-22.4). ' +
      'By hand: a 600,00 + 1.410,00 + 150,00 = 2.160,00 vs advances 2.160,00 → 0; ' +
      'b 400,00 + 590,00 = 990,00 vs 960,00 → Nachzahlung 30,00; landlord 150,00.',
    input: {
      property: property([
        { id: 'u1', areaCentiM2: 6000 },
        { id: 'u2', areaCentiM2: 4000 },
      ]),
      period: Y2025,
      tenancies: [
        tenancy(
          'a',
          'u1',
          '2020-01-01',
          null,
          [{ from: '2020-01-01', persons: 2 }],
          [{ from: '2020-01-01', monthly: 18000 }],
        ),
        {
          ...tenancy(
            'b',
            'u2',
            '2020-01-01',
            null,
            [{ from: '2020-01-01', persons: 1 }],
            [{ from: '2020-01-01', monthly: 8000 }],
          ),
          agreedCategories: ['grundsteuer', 'heizung'],
        },
      ],
      costItems: [
        item('c1', 'grundsteuer', 'Grundsteuer', 100000, { type: 'area' }),
        item('c2', 'heizung', 'Heizung (eigene Ablesung)', 200000, {
          type: 'heatingSplit',
          consumptionPercent: 70,
          byUnit: { u1: 300, u2: 100 },
        }),
        item('c3', 'hauswart', 'Hauswart', 30000, { type: 'units' }),
      ],
    },
  },
  {
    name: '12-household-services-labour',
    description:
      'LR-09 labour shares. Garden by area with vacancy from 01.07. (b 181 days), Hauswart as fixed ' +
      'amounts (labour split by amounts). By hand: Garden a 720,00 / b 238,03 / landlord 241,97, ' +
      'labour a 600,00 / b 198,36; Hauswart labour a 333,33 / b 166,67. ' +
      'a 1.220,00 vs 1.200,00 → 20,00; b 488,03 vs 480,00 → 8,03; landlord 391,97.',
    input: {
      property: property([
        { id: 'u1', areaCentiM2: 6000 },
        { id: 'u2', areaCentiM2: 4000 },
      ]),
      period: Y2025,
      tenancies: [
        tenancy(
          'a',
          'u1',
          '2020-01-01',
          null,
          [{ from: '2020-01-01', persons: 1 }],
          [{ from: '2020-01-01', monthly: 10000 }],
        ),
        tenancy(
          'b',
          'u2',
          '2020-01-01',
          '2025-06-30',
          [{ from: '2020-01-01', persons: 1 }],
          [{ from: '2020-01-01', monthly: 8000 }],
        ),
      ],
      costItems: [
        {
          ...item('c1', 'gartenpflege', 'Gartenpflege', 120000, { type: 'area' }),
          householdServicesLabour: 100000,
        },
        {
          ...item('c2', 'hauswart', 'Hauswart', 90000, {
            type: 'fixedAmounts',
            amounts: [
              { party: { kind: 'tenancy', tenancyId: 'a' }, amount: 50000 },
              { party: { kind: 'tenancy', tenancyId: 'b' }, amount: 25000 },
              { party: { kind: 'landlord' }, amount: 15000 },
            ],
          }),
          householdServicesLabour: 60000,
        },
      ],
    },
  },
  {
    name: '13-non-calendar-across-feb-29',
    description:
      'Period 01.07.2023–30.06.2024 (366 days incl. 29.02.2024). b moves out 29.02. (244 days), ' +
      'vacancy afterwards; advances of a change on 15.02. By hand: area weights 62,5 / 25 / 12,5 % → ' +
      'Grundsteuer a 1.143,75 / b 457,50 / landlord 228,75; Hauswart by unit-days 366/244/122 → ' +
      '366,00 / 244,00 / 122,00. Advances a: 7 × 100 + (14 × 100 + 15 × 120) / 29 = 110,34 + ' +
      '4 × 120 = 1.290,34; b: 8 × 80 = 640,00. Balances a 219,41, b 61,50; landlord 350,75.',
    input: {
      property: property([
        { id: 'u1', areaCentiM2: 5000 },
        { id: 'u2', areaCentiM2: 3000 },
      ]),
      period: { start: '2023-07-01', end: '2024-06-30' },
      tenancies: [
        tenancy(
          'a',
          'u1',
          '2019-01-01',
          null,
          [{ from: '2019-01-01', persons: 2 }],
          [
            { from: '2019-01-01', monthly: 10000 },
            { from: '2024-02-15', monthly: 12000 },
          ],
        ),
        tenancy(
          'b',
          'u2',
          '2019-01-01',
          '2024-02-29',
          [{ from: '2019-01-01', persons: 1 }],
          [{ from: '2019-01-01', monthly: 8000 }],
        ),
      ],
      costItems: [
        item('c1', 'grundsteuer', 'Grundsteuer', 183000, { type: 'area' }),
        item('c2', 'hauswart', 'Hauswart', 73200, { type: 'units' }),
      ],
    },
  },
  {
    name: '14-interim-reading-with-area-part',
    description:
      'Tenant change in u1 on 30.06. with an interim meter reading (§ 9b HeizkostenV, LR-12); heating 1.000,00 split 70 % by the readings a 200 / c 300 / b 500 and 30 % by area × days (LR-07, T-44b). By hand: readings part 700,00 → 140,00 / 210,00 / 350,00; area part 300,00 by m²-days 1.086.000 / 1.104.000 / 1.460.000 → 89,26 / 90,74 (leftover cent) / 120,00. Totals a 229,26 vs advances 240,00 → Guthaben 10,74; c 300,74 vs 300,00 → Nachzahlung 0,74; b 470,00 vs 480,00 → Guthaben 10,00.',
    input: {
      property: property([
        { id: 'u1', areaCentiM2: 6000 },
        { id: 'u2', areaCentiM2: 4000 },
      ]),
      period: Y2025,
      tenancies: [
        tenancy(
          'a',
          'u1',
          '2020-01-01',
          '2025-06-30',
          [{ from: '2020-01-01', persons: 1 }],
          [{ from: '2020-01-01', monthly: 4000 }],
        ),
        tenancy(
          'c',
          'u1',
          '2025-07-01',
          null,
          [{ from: '2025-07-01', persons: 2 }],
          [{ from: '2025-07-01', monthly: 5000 }],
        ),
        tenancy(
          'b',
          'u2',
          '2020-01-01',
          null,
          [{ from: '2020-01-01', persons: 1 }],
          [{ from: '2020-01-01', monthly: 4000 }],
        ),
      ],
      costItems: [
        item('c1', 'heizung', 'Heizung (Zwischenablesung)', 100000, {
          type: 'consumptionByParty',
          consumptionPercent: 70,
          readings: [
            { party: { kind: 'tenancy', tenancyId: 'a' }, value: 200 },
            { party: { kind: 'tenancy', tenancyId: 'c' }, value: 300 },
            { party: { kind: 'tenancy', tenancyId: 'b' }, value: 500 },
          ],
        }),
      ],
    },
  },
];
