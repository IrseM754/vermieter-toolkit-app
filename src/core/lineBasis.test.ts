import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { describeLineBasis, formatScaled } from './lineBasis';
import { computeStatement } from './statement';
import { makeCostItem, makeProperty, makeTenancy, year } from '../../tests/builders';
import type { CostItem } from './domain';

describe('formatScaled', () => {
  it('formats German numbers with thousands dots and fixed decimals', () => {
    expect(formatScaled(2_190_000n, 2)).toBe('21.900,00');
    expect(formatScaled(5n, 2)).toBe('0,05');
    expect(formatScaled(1234567n)).toBe('1.234.567');
    expect(formatScaled(-1500n, 2)).toBe('-15,00');
    expect(formatScaled(0n)).toBe('0');
  });

  it('round-trips: removing dots and the comma gives back the digits', () => {
    fc.assert(
      fc.property(
        fc.bigInt({ min: 0n, max: 10n ** 15n }),
        fc.integer({ min: 0, max: 3 }),
        (v, s) => {
          expect(BigInt(formatScaled(v, s).replace(/[.,]/g, ''))).toBe(v);
        },
      ),
    );
  });
});

describe('describeLineBasis (T-22.12, LR-04)', () => {
  // u1 60 m² tenant A all year (2 persons, from 01.07. 3 persons); u2 40 m² tenant B until 30.06.
  const items: CostItem[] = [
    makeCostItem({ id: 'gs', amount: 100000, label: 'Grundsteuer', key: { type: 'area' } }),
    makeCostItem({ id: 'm', amount: 50000, label: 'Müll', key: { type: 'persons' } }),
    makeCostItem({
      id: 'h',
      amount: 120000,
      label: 'Heizung',
      category: 'heizung',
      key: {
        type: 'fixedAmounts',
        amounts: [
          { party: { kind: 'tenancy', tenancyId: 'A' }, amount: 80000 },
          { party: { kind: 'tenancy', tenancyId: 'B' }, amount: 25000 },
          { party: { kind: 'landlord' }, amount: 15000 },
        ],
      },
    }),
    makeCostItem({
      id: 'd1',
      amount: 36500,
      label: 'Zähler EG',
      key: { type: 'direct', unitId: 'u1' },
    }),
    makeCostItem({
      id: 'd2',
      amount: 36500,
      label: 'Zähler OG',
      key: { type: 'direct', unitId: 'u2' },
    }),
    makeCostItem({
      id: 'ww',
      amount: 100000,
      label: 'Warmwasser',
      category: 'warmwasser',
      key: { type: 'heatingSplit', consumptionPercent: 70, byUnit: { u1: 300, u2: 100 } },
    }),
  ];
  const result = computeStatement({
    property: makeProperty([
      { id: 'u1', areaCentiM2: 6000 },
      { id: 'u2', areaCentiM2: 4000 },
    ]),
    period: year(2025),
    tenancies: [
      makeTenancy({
        id: 'A',
        unitId: 'u1',
        start: '2020-01-01',
        persons: [
          { from: '2020-01-01', persons: 2 },
          { from: '2025-07-01', persons: 3 },
        ],
      }),
      makeTenancy({ id: 'B', unitId: 'u2', start: '2020-01-01', end: '2025-06-30' }),
    ],
    costItems: items,
  });
  if (!result.ok) throw new Error('unexpected problems');
  const lineOfRaw = (tenancyId: string, itemId: string) => {
    const line = result.tenancies
      .find((t) => t.tenancy.id === tenancyId)
      ?.lines.find((l) => l.costItemId === itemId);
    if (!line) throw new Error('missing line');
    return line;
  };
  const itemOf = (itemId: string) => {
    const item = items.find((i) => i.id === itemId);
    if (!item) throw new Error('missing item');
    return item;
  };
  const lineOf = (tenancyId: string, itemId: string) => {
    const line = result.tenancies
      .find((t) => t.tenancy.id === tenancyId)
      ?.lines.find((l) => l.costItemId === itemId);
    const item = items.find((i) => i.id === itemId);
    if (!line || !item) throw new Error('missing line');
    return describeLineBasis(line, item);
  };

  it('area: m² × days, building total and the share', () => {
    // A: 60 m² × 365 = 21.900 m²-days; total 21.900 + 40 × 181 + vacancy 40 × 184 = 36.500
    expect(lineOf('A', 'gs')).toEqual({
      keyLabel: 'Wohnfläche',
      tenancyPart: '60,00 m² × 365 Tage = 21.900,00 m²-Tage',
      total: '36.500,00 m²-Tage',
      calculation: '1.000,00 € × 21.900,00 / 36.500,00 = 600,00 €',
    });
  });

  it('persons: one part per person-count period', () => {
    // A: 2 × 181 + 3 × 184 = 914 person-days; B: 1 × 181; vacancy 0 → total 1.095
    expect(lineOf('A', 'm').tenancyPart).toBe(
      '2 Personen × 181 Tage + 3 Personen × 184 Tage = 914 Personentage',
    );
    expect(lineOf('B', 'm').tenancyPart).toBe('1 Person × 181 Tage = 181 Personentage');
    expect(lineOf('A', 'm').total).toBe('1.095 Personentage');
  });

  it('fixed amounts: refers to the provider statement', () => {
    expect(lineOf('B', 'h')).toEqual({
      keyLabel: 'Einzelbetrag laut Abrechnung',
      tenancyPart: 'Betrag laut Abrechnung des Dienstleisters',
      total: '',
      calculation: 'Ihr Anteil 250,00 € von 1.200,00 €',
    });
  });

  it('heating split: both parts with their calculation (T-54.2)', () => {
    // Parts 700,00 / 300,00 €. B: consumption 100 × 181 = 18.100 of 146.000 (A 109.500, vacancy
    // 18.400) → 86,78 €; area 40 m² × 181 = 7.240,00 of 36.500,00 m²-days → 59,51 €; sum 146,29 €.
    expect(lineOf('B', 'ww')).toEqual({
      keyLabel: '70 % Verbrauch, 30 % Wohnfläche',
      tenancyPart:
        'Verbrauchsanteil: 18.100 von 146.000 Verbrauchstage; Flächenanteil: 7.240,00 von 36.500,00 m²-Tage',
      total: '',
      calculation:
        'Verbrauchsanteil 700,00 € × 18.100 / 146.000 = 86,78 € + Flächenanteil 300,00 € × 7.240,00 / 36.500,00 = 59,51 €; zusammen 146,29 €',
    });
  });

  it('direct key: plain text, days only when the unit changed hands (T-54.24)', () => {
    expect(lineOf('A', 'd1')).toEqual({
      keyLabel: 'Direkte Zuordnung',
      tenancyPart: 'Direkt Ihrer Wohnung zugeordnet',
      total: '',
      calculation: '365,00 € = 365,00 €',
    });
    // B left on 30.06.: 181 of 365 days → 181,00 €; the vacancy rest stays with the landlord.
    expect(lineOf('B', 'd2')).toEqual({
      keyLabel: 'Direkte Zuordnung',
      tenancyPart: 'Direkt Ihrer Wohnung zugeordnet, anteilig nach Tagen: 181 Tage',
      total: '365 Tage',
      calculation: '365,00 € × 181 / 365 = 181,00 €',
    });
  });

  it('area with the whole period: plain "m² von m² Gesamtfläche" (T-54.4)', () => {
    // A lives in u1 all 365 days; total 36.500,00 m²-days / 365 = 100,00 m².
    expect(describeLineBasis(lineOfRaw('A', 'gs'), itemOf('gs'), 365)).toEqual({
      keyLabel: 'Wohnfläche',
      tenancyPart: '60,00 m²',
      total: '100,00 m² Gesamtfläche',
      calculation: '1.000,00 € × 60,00 / 100,00 = 600,00 €',
    });
    // B only half the year: the detailed day form stays.
    expect(describeLineBasis(lineOfRaw('B', 'gs'), itemOf('gs'), 365).tenancyPart).toBe(
      '40,00 m² × 181 Tage = 7.240,00 m²-Tage',
    );
    // Persons is never shown in the plain form (counts change over time).
    expect(describeLineBasis(lineOfRaw('A', 'm'), itemOf('m'), 365).tenancyPart).toContain(
      'Personentage',
    );
  });
});

describe('describeLineBasis: interim reading with a percentage (T-44b)', () => {
  it('shows the reading part and the area part with their calculations', () => {
    const item = makeCostItem({
      id: 'h',
      amount: 100000,
      label: 'Heizung',
      category: 'heizung',
      key: {
        type: 'consumptionByParty',
        consumptionPercent: 70,
        readings: [
          { party: { kind: 'tenancy', tenancyId: 'A' }, value: 200 },
          { party: { kind: 'tenancy', tenancyId: 'C' }, value: 300 },
          { party: { kind: 'tenancy', tenancyId: 'B' }, value: 500 },
        ],
      },
    });
    const result = computeStatement({
      property: makeProperty([
        { id: 'u1', areaCentiM2: 6000 },
        { id: 'u2', areaCentiM2: 4000 },
      ]),
      period: year(2025),
      tenancies: [
        makeTenancy({ id: 'A', unitId: 'u1', start: '2020-01-01', end: '2025-06-30' }),
        makeTenancy({ id: 'C', unitId: 'u1', start: '2025-07-01' }),
        makeTenancy({ id: 'B', unitId: 'u2', start: '2020-01-01' }),
      ],
      costItems: [item],
    });
    if (!result.ok) throw new Error('unexpected problems');
    const line = result.tenancies[0]?.lines[0];
    if (!line) throw new Error('missing line');
    const basis = describeLineBasis(line, item, 365);
    expect(basis.keyLabel).toBe('70 % nach Zählerwert je Mieter, 30 % Wohnfläche');
    expect(basis.tenancyPart).toBe(
      'Verbrauchsanteil: 200 von 1.000 Zählerwerten; Flächenanteil: 10.860,00 von 36.500,00 m²-Tage',
    );
    expect(basis.calculation).toBe(
      'Verbrauchsanteil 700,00 € × 200 / 1.000 = 140,00 € + Flächenanteil 300,00 € × 10.860,00 / 36.500,00 = 89,26 €; zusammen 229,26 €',
    );
  });
});
