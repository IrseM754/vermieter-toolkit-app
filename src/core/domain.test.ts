import { describe, expect, it } from 'vitest';
import {
  costItemSchema,
  distributionKeySchema,
  isNonAllocatableCategory,
  partyKey,
  propertySchema,
  statementInputSchema,
  tenancySchema,
} from './domain';

const validProperty = {
  id: 'p1',
  name: 'Musterhaus',
  street: 'Musterstraße 1',
  zip: '12345',
  city: 'Musterstadt',
  units: [
    { id: 'u1', label: 'EG', areaCentiM2: 6550 },
    { id: 'u2', label: 'OG', areaCentiM2: 7000, mea: 500 },
  ],
};

const validTenancy = {
  id: 't1',
  unitId: 'u1',
  tenantNames: ['Erika Mustermann'],
  start: '2024-01-01',
  end: null,
  personCounts: [{ from: '2024-01-01', persons: 2 }],
  advancePayments: [{ from: '2024-01-01', monthly: 15000 }],
};

describe('propertySchema', () => {
  it('accepts a valid property', () => {
    expect(propertySchema.safeParse(validProperty).success).toBe(true);
  });

  it('rejects duplicate unit ids, zero area and missing units', () => {
    const dup = { ...validProperty, units: [validProperty.units[0], validProperty.units[0]] };
    expect(propertySchema.safeParse(dup).success).toBe(false);
    const zeroArea = { ...validProperty, units: [{ id: 'u1', label: 'EG', areaCentiM2: 0 }] };
    expect(propertySchema.safeParse(zeroArea).success).toBe(false);
    expect(propertySchema.safeParse({ ...validProperty, units: [] }).success).toBe(false);
    const fractional = { ...validProperty, units: [{ id: 'u1', label: 'EG', areaCentiM2: 65.5 }] };
    expect(propertySchema.safeParse(fractional).success).toBe(false);
  });
});

describe('tenancySchema', () => {
  it('accepts a valid tenancy', () => {
    expect(tenancySchema.safeParse(validTenancy).success).toBe(true);
  });

  it.each([
    ['end before start', { end: '2023-12-31' }],
    ['invalid date', { start: '2024-02-30' }],
    ['no tenant name', { tenantNames: [] }],
    [
      'person counts start after tenancy start',
      { personCounts: [{ from: '2024-02-01', persons: 1 }] },
    ],
    [
      'person counts not ascending',
      {
        personCounts: [
          { from: '2024-01-01', persons: 1 },
          { from: '2024-01-01', persons: 2 },
        ],
      },
    ],
    [
      'advance starts after tenancy start',
      { advancePayments: [{ from: '2024-03-01', monthly: 1 }] },
    ],
    [
      'advances not ascending',
      {
        advancePayments: [
          { from: '2024-05-01', monthly: 1 },
          { from: '2024-01-01', monthly: 1 },
        ],
      },
    ],
    ['negative advance', { advancePayments: [{ from: '2024-01-01', monthly: -1 }] }],
    ['fractional cents', { advancePayments: [{ from: '2024-01-01', monthly: 1.5 }] }],
  ])('rejects %s', (_name, patch) => {
    expect(tenancySchema.safeParse({ ...validTenancy, ...patch }).success).toBe(false);
  });

  it('allows a tenancy without advance payments', () => {
    expect(tenancySchema.safeParse({ ...validTenancy, advancePayments: [] }).success).toBe(true);
  });
});

describe('distributionKeySchema and costItemSchema', () => {
  it.each([
    { type: 'area' },
    { type: 'persons' },
    { type: 'units' },
    { type: 'mea' },
    { type: 'consumption', byUnit: { u1: 120, u2: 80 } },
    { type: 'direct', unitId: 'u1' },
    { type: 'customRatio', byUnit: { u1: 1, u2: 2 } },
    {
      type: 'fixedAmounts',
      amounts: [
        { party: { kind: 'tenancy', tenancyId: 't1' }, amount: 50000 },
        { party: { kind: 'landlord' }, amount: 1000 },
      ],
    },
  ])('accepts key %j', (key) => {
    expect(distributionKeySchema.safeParse(key).success).toBe(true);
  });

  it.each([
    { type: 'nonsense' },
    { type: 'consumption', byUnit: { u1: -1 } },
    { type: 'fixedAmounts', amounts: [] },
  ])('rejects key %j', (key) => {
    expect(distributionKeySchema.safeParse(key).success).toBe(false);
  });

  it('accepts BetrKV and non-allocatable categories, rejects unknown ones', () => {
    const base = {
      id: 'c1',
      label: 'Grundsteuer',
      amount: 12345,
      key: { type: 'area' },
      agreedInLease: true,
    };
    expect(costItemSchema.safeParse({ ...base, category: 'grundsteuer' }).success).toBe(true);
    expect(costItemSchema.safeParse({ ...base, category: 'verwaltung' }).success).toBe(true);
    expect(costItemSchema.safeParse({ ...base, category: 'miete' }).success).toBe(false);
  });

  it('classifies non-allocatable categories (LR-05)', () => {
    expect(isNonAllocatableCategory('verwaltung')).toBe(true);
    expect(isNonAllocatableCategory('instandhaltung')).toBe(true);
    expect(isNonAllocatableCategory('grundsteuer')).toBe(false);
  });
});

describe('statementInputSchema', () => {
  it('accepts a complete input and brands values', () => {
    const parsed = statementInputSchema.parse({
      property: validProperty,
      period: { start: '2024-01-01', end: '2024-12-31' },
      tenancies: [validTenancy],
      costItems: [
        {
          id: 'c1',
          category: 'grundsteuer',
          label: 'Grundsteuer',
          amount: 50000,
          key: { type: 'area' },
          agreedInLease: true,
        },
      ],
    });
    expect(parsed.period.end).toBe('2024-12-31');
    expect(parsed.costItems[0]?.amount).toBe(50000);
  });

  it('rejects a reversed period', () => {
    const result = statementInputSchema.safeParse({
      property: validProperty,
      period: { start: '2024-12-31', end: '2024-01-01' },
      tenancies: [],
      costItems: [],
    });
    expect(result.success).toBe(false);
  });
});

describe('partyKey', () => {
  it('is stable', () => {
    expect(partyKey({ kind: 'landlord' })).toBe('landlord');
    expect(partyKey({ kind: 'tenancy', tenancyId: 't1' })).toBe('tenancy:t1');
  });
});

describe('unique ids (review finding 2, T-22.2)', () => {
  const input = (tenancies: unknown[], costItems: unknown[]) => ({
    property: validProperty,
    period: { start: '2024-01-01', end: '2024-12-31' },
    tenancies,
    costItems,
  });
  const item = {
    id: 'c1',
    category: 'grundsteuer',
    label: 'G',
    amount: 1,
    key: { type: 'area' },
    agreedInLease: true,
  };

  it('rejects duplicate tenancy ids', () => {
    const r = statementInputSchema.safeParse(
      input([validTenancy, { ...validTenancy, unitId: 'u2' }], []),
    );
    expect(r.success).toBe(false);
    expect(!r.success && r.error.issues[0]?.message).toContain('Doppelte Mietverhältnis-ID t1');
  });

  it('rejects duplicate cost item ids', () => {
    const r = statementInputSchema.safeParse(input([], [item, item]));
    expect(!r.success && r.error.issues[0]?.path).toEqual(['costItems', 1, 'id']);
  });

  it('accepts distinct ids', () => {
    expect(
      statementInputSchema.safeParse(input([validTenancy], [item, { ...item, id: 'c2' }])).success,
    ).toBe(true);
  });
});

describe('plausibility bounds (review finding 17, T-22.17)', () => {
  it('rejects dates outside 1900–2200 and absurd amounts', () => {
    expect(tenancySchema.safeParse({ ...validTenancy, start: '1899-12-31' }).success).toBe(false);
    expect(
      statementInputSchema.safeParse({
        property: validProperty,
        period: { start: '9999-01-01', end: '9999-12-31' },
        tenancies: [],
        costItems: [],
      }).success,
    ).toBe(false);
    const item = {
      id: 'c',
      category: 'grundsteuer',
      label: 'G',
      key: { type: 'area' },
      agreedInLease: true,
    };
    expect(costItemSchema.safeParse({ ...item, amount: 100_000_000_000 }).success).toBe(true);
    expect(costItemSchema.safeParse({ ...item, amount: 100_000_000_001 }).success).toBe(false);
    expect(costItemSchema.safeParse({ ...item, amount: -100_000_000_001 }).success).toBe(false);
  });
});
