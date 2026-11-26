import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { isoDate } from '../../core/dates';
import type { CostItem, Tenancy, Unit } from '../../core/domain';
import { cents } from '../../core/money';
import {
  emptyHeatingForm,
  formToHeatingItem,
  heatingItemToForm,
  heatingParties,
  isHeatingItem,
  referencedParties,
} from './heatingForm';

const units: Unit[] = [
  { id: 'u1', label: 'EG', areaCentiM2: 6000 },
  { id: 'u2', label: 'OG', areaCentiM2: 4000 },
];
const period = { start: isoDate('2025-01-01'), end: isoDate('2025-12-31') };

function tenancy(
  id: string,
  unitId: string,
  start: string,
  end: string | null,
  ownUse = false,
): Tenancy {
  return {
    id,
    unitId,
    tenantNames: [`Mieter ${id}`],
    start: isoDate(start),
    end: end === null ? null : isoDate(end),
    personCounts: [{ from: isoDate(start), persons: 1 }],
    advancePayments: [],
    ...(ownUse ? { ownUse: true } : {}),
  };
}

const tenancies = [
  tenancy('t1', 'u1', '2024-01-01', null),
  tenancy('t2', 'u2', '2025-04-01', null),
  tenancy('old', 'u2', '2020-01-01', '2024-12-31'),
  tenancy('own', 'u2', '2025-01-01', '2025-03-31', true),
];
const parties = heatingParties(tenancies, units, period);

describe('heating parties (T-44)', () => {
  it('lists tenancies in the period without own use, then the landlord', () => {
    expect(parties.map((p) => [p.key, p.label])).toEqual([
      ['tenancy:t1', 'EG: Mieter t1'],
      ['tenancy:t2', 'OG: Mieter t2'],
      ['landlord', 'Vermieter (Leerstand, Eigennutzung)'],
    ]);
  });

  it('keeps parties an existing item refers to', () => {
    const list = heatingParties(tenancies, units, period, [
      { kind: 'tenancy', tenancyId: 'gone' },
      { kind: 'tenancy', tenancyId: 't1' },
    ]);
    expect(list.map((p) => p.key)).toEqual([
      'tenancy:t1',
      'tenancy:t2',
      'tenancy:gone',
      'landlord',
    ]);
  });
});

describe('heating form (T-44)', () => {
  const base = {
    ...emptyHeatingForm('h1', units),
    label: 'Heizkosten laut ista',
    amount: '3.000,00',
  };

  it('builds fixed amounts from the provider result; empty landlord row = no share', () => {
    const result = formToHeatingItem(
      {
        ...base,
        partyAmounts: { 'tenancy:t1': '2.000', 'tenancy:t2': '1.000,00' },
        providerSharePercent: '70 %',
      },
      units,
      parties,
    );
    expect(result).toEqual({
      ok: true,
      item: {
        id: 'h1',
        category: 'heizung_warmwasser_verbunden',
        label: 'Heizkosten laut ista',
        amount: 300000,
        key: {
          type: 'fixedAmounts',
          amounts: [
            { party: { kind: 'tenancy', tenancyId: 't1' }, amount: 200000 },
            { party: { kind: 'tenancy', tenancyId: 't2' }, amount: 100000 },
          ],
        },
        agreedInLease: true,
        consumptionSharePercent: 70,
      },
    });
  });

  it('reports a mismatch between parts and total with the difference', () => {
    const result = formToHeatingItem(
      { ...base, partyAmounts: { 'tenancy:t1': '2.000', 'tenancy:t2': '900', landlord: '50' } },
      units,
      parties,
    );
    expect(result).toEqual({
      ok: false,
      errors: {
        parties:
          'Die Einzelbeträge ergeben 2.950,00 €, der Gesamtbetrag ist 3.000,00 €. Bitte angleichen (Differenz 50,00 €).',
      },
    });
  });

  it('requires an amount for every tenancy', () => {
    const result = formToHeatingItem(
      { ...base, partyAmounts: { 'tenancy:t1': '3000' } },
      units,
      parties,
    );
    expect(result).toMatchObject({
      ok: false,
      errors: { 'party.tenancy:t2': expect.stringMatching(/0 falls keiner/) as unknown },
    });
  });

  it('builds a manual split (consumption % + area)', () => {
    const result = formToHeatingItem(
      {
        ...base,
        method: 'manual',
        consumptionPercent: '70',
        unitValues: { u1: '1.200', u2: '800' },
      },
      units,
      parties,
    );
    expect(result).toMatchObject({
      ok: true,
      item: {
        key: { type: 'heatingSplit', consumptionPercent: 70, byUnit: { u1: 1200, u2: 800 } },
      },
    });
    const bad = formToHeatingItem(
      { ...base, method: 'manual', consumptionPercent: '101', unitValues: { u1: '1,5' } },
      units,
      parties,
    );
    expect(bad.ok ? [] : Object.keys(bad.errors).sort()).toEqual([
      'consumptionPercent',
      'unitValues.u1',
      'unitValues.u2',
    ]);
  });

  it('builds a split with a reading per tenancy (interim reading, T-44b)', () => {
    const result = formToHeatingItem(
      {
        ...base,
        method: 'interim',
        consumptionPercent: '70',
        partyReadings: { 'tenancy:t1': '1.200', 'tenancy:t2': '800' },
      },
      units,
      parties,
    );
    expect(result).toMatchObject({
      ok: true,
      item: {
        key: {
          type: 'consumptionByParty',
          consumptionPercent: 70,
          readings: [
            { party: { kind: 'tenancy', tenancyId: 't1' }, value: 1200 },
            { party: { kind: 'tenancy', tenancyId: 't2' }, value: 800 },
          ],
        },
      },
    });
    const bad = formToHeatingItem(
      {
        ...base,
        method: 'interim',
        consumptionPercent: '',
        partyReadings: { 'tenancy:t1': '1,5' },
      },
      units,
      parties,
    );
    // every tenancy needs a whole-number reading; the landlord's is optional
    expect(bad.ok ? [] : Object.keys(bad.errors).sort()).toEqual([
      'consumptionPercent',
      'reading.tenancy:t1',
      'reading.tenancy:t2',
    ]);
  });

  it('an item with readings but no percentage opens with an empty percentage field', () => {
    const values = heatingItemToForm(
      {
        id: 'h1',
        category: 'heizung',
        label: 'x',
        amount: cents(100),
        key: {
          type: 'consumptionByParty',
          readings: [{ party: { kind: 'tenancy', tenancyId: 't1' }, value: 5 }],
        },
        agreedInLease: true,
      },
      units,
    );
    expect(values).toMatchObject({
      method: 'interim',
      consumptionPercent: '',
      partyReadings: { 'tenancy:t1': '5' },
    });
  });

  it('recognises heating items and their parties', () => {
    const item: CostItem = {
      id: 'h1',
      category: 'heizung',
      label: 'x',
      amount: cents(100),
      key: {
        type: 'fixedAmounts',
        amounts: [{ party: { kind: 'landlord' }, amount: cents(100) }],
      },
      agreedInLease: true,
    };
    expect(isHeatingItem(item)).toBe(true);
    expect(isHeatingItem({ ...item, key: { type: 'area' } })).toBe(false);
    expect(isHeatingItem({ ...item, category: 'aufzug' })).toBe(false);
    expect(referencedParties(item)).toEqual([{ kind: 'landlord' }]);
    const readings: CostItem = {
      ...item,
      key: {
        type: 'consumptionByParty',
        consumptionPercent: 70,
        readings: [{ party: { kind: 'tenancy', tenancyId: 'gone' }, value: 1 }],
      },
    };
    expect(isHeatingItem(readings)).toBe(true);
    expect(referencedParties(readings)).toEqual([{ kind: 'tenancy', tenancyId: 'gone' }]);
  });

  const arbItem: fc.Arbitrary<CostItem> = fc
    .record({
      category: fc.constantFrom(
        'heizung' as const,
        'warmwasser' as const,
        'heizung_warmwasser_verbunden' as const,
      ),
      label: fc.stringMatching(/^[A-Za-z][A-Za-z0-9 ]{0,20}[a-z]$/),
      agreedInLease: fc.boolean(),
      labour: fc.option(fc.integer({ min: 0, max: 100_000 }), { nil: undefined }),
      note: fc.option(fc.stringMatching(/^[A-Za-z][a-z ]{0,10}[a-z]$/), { nil: undefined }),
      kind: fc.constantFrom('fixed' as const, 'manual' as const, 'interim' as const),
      parts: fc.tuple(
        fc.integer({ min: -100_000, max: 1_000_000 }),
        fc.integer({ min: 0, max: 1_000_000 }),
        fc.option(fc.integer({ min: 0, max: 100_000 }), { nil: undefined }),
      ),
      share: fc.option(fc.integer({ min: 0, max: 100 }), { nil: undefined }),
      weights: fc.tuple(fc.nat(1_000_000), fc.nat(1_000_000)),
    })
    .map((r): CostItem => {
      const [a, b, landlord] = r.parts;
      const amounts = [
        { party: { kind: 'tenancy' as const, tenancyId: 't1' }, amount: cents(a) },
        { party: { kind: 'tenancy' as const, tenancyId: 't2' }, amount: cents(b) },
        ...(landlord === undefined
          ? []
          : [{ party: { kind: 'landlord' as const }, amount: cents(landlord) }]),
      ];
      const fixed = r.kind === 'fixed';
      const key: CostItem['key'] =
        r.kind === 'fixed'
          ? { type: 'fixedAmounts', amounts }
          : r.kind === 'manual'
            ? {
                type: 'heatingSplit',
                consumptionPercent: r.share ?? 50,
                byUnit: { u1: r.weights[0], u2: r.weights[1] },
              }
            : {
                type: 'consumptionByParty',
                consumptionPercent: r.share ?? 50,
                readings: [
                  { party: { kind: 'tenancy', tenancyId: 't1' }, value: r.weights[0] },
                  { party: { kind: 'tenancy', tenancyId: 't2' }, value: r.weights[1] },
                  ...(landlord === undefined
                    ? []
                    : [{ party: { kind: 'landlord' as const }, value: landlord }]),
                ],
              };
      return {
        id: 'h1',
        category: r.category,
        label: r.label,
        agreedInLease: r.agreedInLease,
        amount: fixed ? cents(a + b + (landlord ?? 0)) : cents(a),
        key,
        ...(r.labour === undefined ? {} : { householdServicesLabour: cents(r.labour) }),
        ...(fixed && r.share !== undefined ? { consumptionSharePercent: r.share } : {}),
        ...(r.note === undefined ? {} : { note: r.note }),
      };
    });

  it('round-trips any heating item through the form (property)', () => {
    fc.assert(
      fc.property(arbItem, (item) => {
        expect(formToHeatingItem(heatingItemToForm(item, units), units, parties)).toEqual({
          ok: true,
          item,
        });
      }),
    );
  });
});
