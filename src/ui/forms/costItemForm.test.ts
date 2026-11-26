import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { costCategorySchema, type CostItem, type Unit } from '../../core/domain';
import { CATEGORY_HELP } from '../../core/legal/categoryHelp';
import { BETRKV_CATEGORIES, NON_ALLOCATABLE_CATEGORIES } from '../../core/legal/constants';
import { cents } from '../../core/money';
import {
  costItemToForm,
  emptyCostItemForm,
  formToCostItem,
  KEY_OPTIONS,
  SIMPLE_KEY_TYPES,
  withCategory,
} from './costItemForm';

const units: Unit[] = [
  { id: 'u1', label: 'EG', areaCentiM2: 6000, mea: 600 },
  { id: 'u2', label: 'OG', areaCentiM2: 4000, mea: 400 },
];

function filled(overrides: Partial<ReturnType<typeof emptyCostItemForm>> = {}) {
  return {
    ...emptyCostItemForm('c1', units),
    category: 'grundsteuer',
    label: 'Grundsteuer 2025',
    amount: '1.234,56',
    keyType: 'area' as const,
    agreedInLease: true,
    ...overrides,
  };
}

describe('category help texts (T-43b, LR-01/LR-05)', () => {
  it('exist for every category and are non-empty', () => {
    const keys = [...BETRKV_CATEGORIES, ...NON_ALLOCATABLE_CATEGORIES].map((c) => c.key);
    expect(Object.keys(CATEGORY_HELP).sort()).toEqual([...keys].sort());
    for (const text of Object.values(CATEGORY_HELP)) expect(text.length).toBeGreaterThan(20);
  });

  it('every simple key type has an option', () => {
    expect(KEY_OPTIONS.map((o) => o.value)).toEqual([...SIMPLE_KEY_TYPES]);
  });
});

describe('cost item form (T-43b)', () => {
  it('builds an item with the chosen area key', () => {
    expect(formToCostItem(filled(), units)).toEqual({
      ok: true,
      item: {
        id: 'c1',
        category: 'grundsteuer',
        label: 'Grundsteuer 2025',
        amount: 123456,
        key: { type: 'area' },
        agreedInLease: true,
      },
    });
  });

  it('keeps labour, note and a negative amount (credit)', () => {
    const result = formToCostItem(
      filled({ amount: '-50', labour: '20,5', note: ' Gutschrift ', agreedInLease: false }),
      units,
    );
    expect(result).toMatchObject({
      ok: true,
      item: {
        amount: -5000,
        householdServicesLabour: 2050,
        note: 'Gutschrift',
        agreedInLease: false,
      },
    });
  });

  it('a new item has no key and no lease confirmation until the user chooses (T-49.8)', () => {
    const fresh = emptyCostItemForm('c1', units);
    expect(fresh.keyType).toBe('');
    expect(fresh.agreedInLease).toBe(false);
    const result = formToCostItem({ ...filled(), keyType: '' }, units);
    expect(result).toEqual({
      ok: false,
      errors: {
        keyType: 'Bitte den Verteilerschlüssel wählen, der im Mietvertrag vereinbart ist.',
      },
    });
  });

  it('lease box default follows the category for new items only (T-49.8)', () => {
    const fresh = emptyCostItemForm('c1', units);
    expect(withCategory(fresh, 'grundsteuer', true).agreedInLease).toBe(true);
    expect(withCategory(fresh, 'sonstige', true).agreedInLease).toBe(false);
    expect(withCategory(fresh, 'antenne_breitband', true).agreedInLease).toBe(false);
    expect(withCategory(fresh, 'verwaltung', true).agreedInLease).toBe(false);
    const existing = { ...fresh, agreedInLease: true };
    expect(withCategory(existing, 'sonstige', false)).toEqual({
      ...existing,
      category: 'sonstige',
    });
  });

  it('builds per-unit keys from whole numbers', () => {
    const result = formToCostItem(
      filled({ keyType: 'consumption', unitValues: { u1: '12.500', u2: '0' } }),
      units,
    );
    expect(result).toMatchObject({
      ok: true,
      item: { key: { type: 'consumption', byUnit: { u1: 12500, u2: 0 } } },
    });
    const direct = formToCostItem(filled({ keyType: 'direct', directUnitId: 'u2' }), units);
    expect(direct).toMatchObject({ ok: true, item: { key: { type: 'direct', unitId: 'u2' } } });
  });

  it('reports German errors per field', () => {
    const result = formToCostItem(
      {
        ...emptyCostItemForm('c1', units),
        keyType: 'customRatio',
        unitValues: { u1: '1,5', u2: '' },
        labour: '-1',
      },
      units,
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(Object.keys(result.errors).sort()).toEqual([
      'amount',
      'category',
      'label',
      'labour',
      'unitValues.u1',
      'unitValues.u2',
    ]);
    expect(result.errors['unitValues.u1']).toBe(
      'Bitte für EG eine ganze Zahl angeben (0 oder mehr, ohne Komma, z. B. 12500).',
    );
  });

  it('rejects "12.5" instead of reading it as 125 (T-49.6)', () => {
    const result = formToCostItem(
      filled({ keyType: 'consumption', unitValues: { u1: '12.5', u2: '1.000' } }),
      units,
    );
    expect(result.ok ? [] : Object.keys(result.errors)).toEqual(['unitValues.u1']);
  });

  it('asks for MEA on the property before the MEA key can be used', () => {
    const noMea: Unit[] = [{ id: 'u1', label: 'EG', areaCentiM2: 6000 }];
    const result = formToCostItem({ ...filled(), keyType: 'mea' }, noMea);
    expect(result).toMatchObject({
      ok: false,
      errors: { keyType: expect.stringMatching(/Miteigentumsanteile/) },
    });
  });

  it('keeps heating keys and the consumption share unchanged', () => {
    const item: CostItem = {
      id: 'h1',
      category: 'heizung',
      label: 'Heizkosten laut ista',
      amount: cents(300000),
      key: {
        type: 'fixedAmounts',
        amounts: [
          { party: { kind: 'tenancy', tenancyId: 't1' }, amount: cents(200000) },
          { party: { kind: 'landlord' }, amount: cents(100000) },
        ],
      },
      agreedInLease: true,
      consumptionSharePercent: 70,
    };
    const form = costItemToForm(item, units);
    expect(form.keyType).toBe('kept');
    expect(formToCostItem({ ...form, label: 'Heizung' }, units)).toEqual({
      ok: true,
      item: { ...item, label: 'Heizung' },
    });
  });

  const arbItem: fc.Arbitrary<CostItem> = fc.record(
    {
      id: fc.constant('c1'),
      category: fc.constantFrom(...costCategorySchema.options),
      label: fc.stringMatching(/^[A-Za-zÄÖÜäöüß][A-Za-z0-9 ]{0,30}[A-Za-z0-9]$/),
      amount: fc.integer({ min: -10_000_000, max: 10_000_000 }).map(cents),
      key: fc.oneof(
        fc.constantFrom(
          { type: 'area' as const },
          { type: 'persons' as const },
          { type: 'units' as const },
          { type: 'mea' as const },
        ),
        fc.constantFrom('u1', 'u2').map((unitId) => ({ type: 'direct' as const, unitId })),
        fc.record({
          type: fc.constantFrom('consumption' as const, 'customRatio' as const),
          byUnit: fc.record({ u1: fc.nat(10_000_000), u2: fc.nat(10_000_000) }),
        }),
      ),
      agreedInLease: fc.boolean(),
      householdServicesLabour: fc.integer({ min: 0, max: 1_000_000 }).map(cents),
      note: fc.stringMatching(/^[A-Za-z][A-Za-z ]{0,20}[a-z]$/),
    },
    { requiredKeys: ['id', 'category', 'label', 'amount', 'key', 'agreedInLease'] },
  );

  it('round-trips any item through the form (property)', () => {
    fc.assert(
      fc.property(arbItem, (item) => {
        expect(formToCostItem(costItemToForm(item, units), units)).toEqual({ ok: true, item });
      }),
    );
  });
});
