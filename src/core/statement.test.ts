import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { computeStatement, exclusionReason, StatementInvariantError } from './statement';
import type { CostItem, PartyRef, StatementInput } from './domain';
import {
  arbUnitTenancies,
  makeCostItem,
  makeProperty,
  makeTenancy,
  year,
} from '../../tests/builders';

/**
 * Hand-calculated scenario, calendar year 2025 (365 days):
 *   u1 60,00 m², tenant A all year, 2 persons, advances 150,00 €/month
 *   u2 40,00 m², tenant B until 30.06. (181 days), 1 person, advances 100,00 €/month; vacant afterwards
 * Costs:
 *   Grundsteuer 1.000,00 € by area             → A 600,00 · B 198,36 · landlord 201,64
 *   Müll          500,00 € by persons           → A 400,66 · B  99,34 · landlord   0,00
 *   Verwalter     300,00 € (non-allocatable)    → landlord 300,00
 *   Heizung     1.200,00 € fixed from provider  → A 800,00 · B 250,00 · landlord 150,00
 * A: share 600,00 + 400,66 + 800,00 = 1.800,66; advances 12 × 150 = 1.800,00 → Nachzahlung 0,66
 * B: share 198,36 + 99,34 + 250,00 = 547,70; advances 6 × 100 = 600,00 → Guthaben 52,30
 */
function scenario(): StatementInput {
  const property = makeProperty([
    { id: 'u1', areaCentiM2: 6000 },
    { id: 'u2', areaCentiM2: 4000 },
  ]);
  return {
    property,
    period: year(2025),
    tenancies: [
      makeTenancy({ id: 'A', unitId: 'u1', start: '2020-01-01', persons: 2, advances: 15000 }),
      makeTenancy({
        id: 'B',
        unitId: 'u2',
        start: '2020-01-01',
        end: '2025-06-30',
        persons: 1,
        advances: 10000,
      }),
    ],
    costItems: [
      makeCostItem({
        id: 'grundsteuer',
        amount: 100000,
        category: 'grundsteuer',
        key: { type: 'area' },
      }),
      makeCostItem({
        id: 'muell',
        amount: 50000,
        category: 'strassenreinigung_muell',
        key: { type: 'persons' },
      }),
      makeCostItem({
        id: 'verwalter',
        amount: 30000,
        category: 'verwaltung',
        key: { type: 'area' },
      }),
      makeCostItem({
        id: 'heizung',
        amount: 120000,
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
    ],
  };
}

describe('computeStatement hand-calculated scenario', () => {
  const result = computeStatement(scenario());
  if (!result.ok) throw new Error(JSON.stringify(result.problems));
  const [a, b] = result.tenancies;

  it('tenant A', () => {
    expect(a?.lines.map((l) => [l.costItemId, l.share])).toEqual([
      ['grundsteuer', 60000],
      ['muell', 40066],
      ['heizung', 80000],
    ]);
    expect(a?.totalShare).toBe(180066);
    expect(a?.advances.credited).toBe(180000);
    expect(a?.balance).toBe(66);
    expect(a?.outcome).toBe('nachzahlung');
    expect(a?.daysInPeriod).toBe(365);
  });

  it('tenant B', () => {
    expect(b?.lines.map((l) => [l.costItemId, l.share])).toEqual([
      ['grundsteuer', 19836],
      ['muell', 9934],
      ['heizung', 25000],
    ]);
    expect(b?.totalShare).toBe(54770);
    expect(b?.advances.credited).toBe(60000);
    expect(b?.balance).toBe(-5230);
    expect(b?.outcome).toBe('guthaben');
    expect(b?.range).toEqual({ start: '2025-01-01', end: '2025-06-30' });
  });

  it('landlord carries vacancy, heating remainder and the non-allocatable item', () => {
    expect(result.items.map((i) => [i.item.id, i.included, i.landlordShare])).toEqual([
      ['grundsteuer', true, 20164],
      ['muell', true, 0],
      ['verwalter', false, 30000],
      ['heizung', true, 15000],
    ]);
    expect(result.items[2]?.exclusionReason).toBe('nonAllocatable');
    expect(result.landlordTotal).toBe(65164);
  });

  it('lines carry Rechenweg data (LR-04)', () => {
    const line = a?.lines[0];
    expect(line?.itemTotal).toBe(100000);
    expect(line?.keyType).toBe('area');
    expect(line?.totalWeight).toBe(3_650_000n);
    expect(line?.tenancyWeight).toBe(2_190_000n);
    expect(line?.components).toHaveLength(1);
  });

  it('lists the rules used and flags the unverified ones', () => {
    expect(result.rulesUsed).toEqual(
      expect.arrayContaining([
        'LR-01',
        'LR-04',
        'LR-05',
        'LR-06',
        'LR-07',
        'LR-11',
        'LR-13',
        'LR-15',
      ]),
    );
    // B moves out into vacancy, nobody moves in: vacancy (LR-11), not a tenant change (T-22.18)
    expect(result.rulesUsed).not.toContain('LR-12');
    expect(result.unverifiedRules).toEqual(result.rulesUsed); // all rules are VERIFY today
  });
});

describe('computeStatement details', () => {
  it('items not agreed in the lease are excluded', () => {
    const input = scenario();
    const notAgreed = makeCostItem({
      id: 'garten',
      amount: 9999,
      category: 'gartenpflege',
      agreedInLease: false,
    });
    expect(exclusionReason(notAgreed)).toBe('notAgreedInLease');
    const result = computeStatement({ ...input, costItems: [notAgreed] });
    expect(result.ok && result.tenancies.every((t) => t.lines.length === 0)).toBe(true);
    expect(result.ok && result.items[0]?.landlordShare).toBe(9999);
  });

  it('splits § 35a labour costs in the same proportion (LR-09)', () => {
    const input = scenario();
    const garden = makeCostItem({
      id: 'garten',
      amount: 100000,
      category: 'gartenpflege',
      key: { type: 'area' },
      householdServicesLabour: 80000,
    });
    const result = computeStatement({ ...input, costItems: [garden] });
    if (!result.ok) throw new Error('unexpected');
    // labour 800,00 by the same weights: A 480,00 exact; B 158,6849 -> 158,68; landlord 161,3151 -> 161,32
    // (floors sum to 799,99; the leftover cent goes to the larger remainder: landlord .5151 > B .4849)
    expect(result.tenancies[0]?.householdServices).toEqual([
      { costItemId: 'garten', label: garden.label, amount: 48000, splitByAmount: false },
    ]);
    expect(result.tenancies[1]?.householdServices[0]?.amount).toBe(15868);
    expect(result.rulesUsed).toContain('LR-09');
  });

  it('labour on a fixedAmounts item is split by the amounts', () => {
    const input = scenario();
    const heating = input.costItems[3] as CostItem;
    const result = computeStatement({
      ...input,
      costItems: [{ ...heating, householdServicesLabour: 12000 as never }],
    });
    if (!result.ok) throw new Error('unexpected');
    // 120,00 by 800/250/150 → 80,00 / 25,00 / 15,00
    expect(result.tenancies[0]?.householdServices[0]?.amount).toBe(8000);
    expect(result.tenancies[1]?.householdServices[0]?.amount).toBe(2500);
    // …and the line says so, so the PDF can label it (T-54.15).
    expect(result.tenancies[0]?.householdServices[0]?.splitByAmount).toBe(true);
  });

  it('a tenancy outside the period gets no statement', () => {
    const input = scenario();
    const old = makeTenancy({ id: 'old', unitId: 'u2', start: '2019-01-01', end: '2019-12-31' });
    const result = computeStatement({ ...input, tenancies: [...input.tenancies, old] });
    expect(result.ok && result.tenancies.map((t) => t.tenancy.id)).toEqual(['A', 'B']);
  });

  it('balance of exactly zero is "ausgeglichen"', () => {
    const property = makeProperty([{ id: 'u1' }]);
    const result = computeStatement({
      property,
      period: year(2025),
      tenancies: [makeTenancy({ id: 'A', unitId: 'u1', start: '2020-01-01', advances: 1000 })],
      costItems: [makeCostItem({ id: 'c', amount: 12000 })],
    });
    expect(result.ok && result.tenancies[0]?.outcome).toBe('ausgeglichen');
  });

  it('reports occupancy and cost item problems instead of a result', () => {
    const input = scenario();
    const overlapping = makeTenancy({ id: 'C', unitId: 'u1', start: '2025-03-01' });
    const r1 = computeStatement({ ...input, tenancies: [...input.tenancies, overlapping] });
    expect(r1.ok).toBe(false);
    expect(!r1.ok && r1.problems[0]?.kind).toBe('occupancy');

    const badKey = makeCostItem({ id: 'x', amount: 100, key: { type: 'mea' } });
    const r2 = computeStatement({ ...input, costItems: [badKey] });
    expect(!r2.ok && r2.problems).toEqual([
      { kind: 'costItem', costItemId: 'x', problem: { kind: 'missingMea', unitId: 'u1' } },
      { kind: 'costItem', costItemId: 'x', problem: { kind: 'missingMea', unitId: 'u2' } },
    ]);
  });
});

describe('computeStatement properties', () => {
  const period = year(2024);
  const property = makeProperty([
    { id: 'u1', areaCentiM2: 7311 },
    { id: 'u2', areaCentiM2: 5489 },
  ]);
  const arbItems = fc.array(
    fc.record({
      amount: fc.integer({ min: 0, max: 5_000_000 }),
      key: fc.constantFrom(
        { type: 'area' as const },
        { type: 'units' as const },
        { type: 'direct' as const, unitId: 'u2' },
      ),
      category: fc.constantFrom('grundsteuer', 'wasserversorgung', 'verwaltung', 'instandhaltung'),
      agreedInLease: fc.boolean(),
    }),
    { maxLength: 8 },
  );
  const arbInput = fc
    .tuple(arbUnitTenancies('u1', period), arbUnitTenancies('u2', period), arbItems)
    .map(([a, b, items]) => ({
      property,
      period,
      tenancies: [...a, ...b],
      costItems: items.map((it, i) => makeCostItem({ id: `c${String(i)}`, ...it })),
    }));

  it('tenant shares + landlord share = total costs; balance = share − advances', () => {
    fc.assert(
      fc.property(arbInput, (input) => {
        const result = computeStatement(input);
        expect(result.ok).toBe(true);
        if (!result.ok) return;
        const tenantTotal = result.tenancies.reduce((s, t) => s + t.totalShare, 0);
        const allCosts = input.costItems.reduce((s, c) => s + c.amount, 0);
        expect(tenantTotal + result.landlordTotal).toBe(allCosts);
        for (const t of result.tenancies) {
          expect(t.balance).toBe(t.totalShare - t.advances.credited);
          expect(
            t.lines.every((l) =>
              input.costItems.find(
                (c) => c.id === l.costItemId && exclusionReason(c) === undefined,
              ),
            ),
          ).toBe(true);
        }
      }),
    );
  });
});

describe('money conservation (review finding 1, T-22.1)', () => {
  it('rejects a fixed amount for a tenancy that ended before the period', () => {
    const property = makeProperty([{ id: 'u1' }]);
    const result = computeStatement({
      property,
      period: year(2025),
      tenancies: [
        makeTenancy({ id: 'old', unitId: 'u1', start: '2020-01-01', end: '2024-06-30' }),
        makeTenancy({ id: 'new', unitId: 'u1', start: '2024-07-01' }),
      ],
      costItems: [
        makeCostItem({
          id: 'h',
          amount: 100000,
          category: 'heizung',
          key: {
            type: 'fixedAmounts',
            amounts: [
              { party: { kind: 'tenancy', tenancyId: 'old' }, amount: 30000 },
              { party: { kind: 'tenancy', tenancyId: 'new' }, amount: 70000 },
            ],
          },
        }),
      ],
    });
    expect(!result.ok && result.problems).toEqual([
      {
        kind: 'costItem',
        costItemId: 'h',
        problem: { kind: 'fixedAmountsUnknownTenancy', tenancyId: 'old' },
      },
    ]);
  });

  it('throws on unvalidated input that would bill a cost twice (duplicate tenancy ids)', () => {
    const property = makeProperty([{ id: 'u1' }, { id: 'u2' }]);
    expect(() =>
      computeStatement({
        property,
        period: year(2025),
        tenancies: [
          makeTenancy({ id: 't', unitId: 'u1', start: '2020-01-01' }),
          makeTenancy({ id: 't', unitId: 'u2', start: '2020-01-01' }),
        ],
        costItems: [makeCostItem({ id: 'c', amount: 100000 })],
      }),
    ).toThrow(StatementInvariantError);
  });
});

describe('Eigennutzung / own use (review finding 5, T-22.5)', () => {
  // Two-family house: landlord lives in u1 (2 persons), tenant T in u2 (1 person). Water 900,00 € by persons.
  const property = makeProperty([
    { id: 'u1', areaCentiM2: 8000 },
    { id: 'u2', areaCentiM2: 6000 },
  ]);
  const tenancies = [
    makeTenancy({ id: 'own', unitId: 'u1', start: '2010-01-01', persons: 2, ownUse: true }),
    makeTenancy({ id: 'T', unitId: 'u2', start: '2020-01-01', persons: 1, advances: 5000 }),
  ];

  it('the landlord’s persons count, so the tenant pays only their share', () => {
    const result = computeStatement({
      property,
      period: year(2025),
      tenancies,
      costItems: [
        makeCostItem({
          id: 'w',
          amount: 90000,
          category: 'wasserversorgung',
          key: { type: 'persons' },
        }),
      ],
    });
    if (!result.ok) throw new Error('unexpected');
    // person-days: landlord 2×365, tenant 1×365 → tenant 1/3 = 300,00 €, landlord 600,00 €
    expect(result.tenancies.map((t) => [t.tenancy.id, t.totalShare])).toEqual([['T', 30000]]);
    expect(result.landlordTotal).toBe(60000);
  });

  it('own use cannot receive provider amounts as a tenant', () => {
    const result = computeStatement({
      property,
      period: year(2025),
      tenancies,
      costItems: [
        makeCostItem({
          id: 'h',
          amount: 1000,
          category: 'heizung',
          key: {
            type: 'fixedAmounts',
            amounts: [
              { party: { kind: 'tenancy', tenancyId: 'own' }, amount: 600 },
              { party: { kind: 'tenancy', tenancyId: 'T' }, amount: 400 },
            ],
          },
        }),
      ],
    });
    expect(result.ok).toBe(false);
  });
});

describe('rulesUsed refinements (T-22.18)', () => {
  const property = makeProperty([{ id: 'u1' }, { id: 'u2' }]);
  const rulesFor = (
    tenancies: ReturnType<typeof makeTenancy>[],
    key: Parameters<typeof makeCostItem>[0]['key'] = { type: 'units' },
  ) => {
    const result = computeStatement({
      property,
      period: year(2025),
      tenancies,
      costItems: [makeCostItem({ id: 'c', amount: 10000, key })],
    });
    if (!result.ok) throw new Error('unexpected problems');
    return result.rulesUsed;
  };
  const full = (id: string, unitId: string) =>
    makeTenancy({ id, unitId, start: '2020-01-01', advances: 0 });

  it('always lists the objection period (LR-13)', () => {
    expect(rulesFor([full('A', 'u1'), full('B', 'u2')])).toContain('LR-13');
  });

  it('LR-12 only on a real tenant change, not on vacancy alone', () => {
    const vacancyOnly = [
      makeTenancy({ id: 'A', unitId: 'u1', start: '2020-01-01', end: '2025-06-30', advances: 0 }),
      full('B', 'u2'),
    ];
    expect(rulesFor(vacancyOnly)).not.toContain('LR-12');
    expect(rulesFor(vacancyOnly)).toContain('LR-11');
    const change = [
      ...vacancyOnly,
      makeTenancy({ id: 'C', unitId: 'u1', start: '2025-08-01', advances: 0 }),
    ];
    expect(rulesFor(change)).toContain('LR-12');
  });

  it('consumption and heatingSplit keys use LR-06; units key does not', () => {
    const t = [full('A', 'u1'), full('B', 'u2')];
    expect(rulesFor(t)).not.toContain('LR-06');
    expect(rulesFor(t, { type: 'consumption', byUnit: { u1: 1, u2: 2 } })).toContain('LR-06');
    expect(
      rulesFor(t, { type: 'heatingSplit', consumptionPercent: 70, byUnit: { u1: 1, u2: 2 } }),
    ).toContain('LR-06');
  });
});

describe('lease-agreed categories per tenancy (T-22.4)', () => {
  // u1 60 m² tenant A, u2 40 m² tenant B, both all year; Grundsteuer 1.000,00 € and
  // Wasser 500,00 € by area → A 600,00 + 300,00, B 400,00 + 200,00.
  // B's lease passes on only Grundsteuer → B's 200,00 water share goes to the landlord;
  // A still pays exactly 300,00 (no redistribution).
  const input = (bCategories?: string[]) => ({
    property: makeProperty([
      { id: 'u1', areaCentiM2: 6000 },
      { id: 'u2', areaCentiM2: 4000 },
    ]),
    period: year(2025),
    tenancies: [
      makeTenancy({ id: 'A', unitId: 'u1', start: '2020-01-01' }),
      makeTenancy({
        id: 'B',
        unitId: 'u2',
        start: '2020-01-01',
        ...(bCategories ? { agreedCategories: bCategories } : {}),
      }),
    ],
    costItems: [
      makeCostItem({ id: 'gs', amount: 100000, category: 'grundsteuer' }),
      makeCostItem({ id: 'w', amount: 50000, category: 'wasserversorgung' }),
    ],
  });

  it('moves a non-agreed share to the landlord, not to other tenants', () => {
    const result = computeStatement(input(['grundsteuer']));
    if (!result.ok) throw new Error('unexpected problems');
    const [a, b] = result.tenancies;
    expect(a?.totalShare).toBe(90000);
    expect(b?.totalShare).toBe(40000);
    expect(b?.lines.map((l) => l.costItemId)).toEqual(['gs']);
    expect(b?.excludedByLease).toEqual([
      { costItemId: 'w', label: 'Kosten w', category: 'wasserversorgung', share: 20000 },
    ]);
    expect(result.landlordTotal).toBe(20000);
    expect(result.items.find((i) => i.item.id === 'w')?.landlordShare).toBe(20000);
  });

  it('no list recorded = every category agreed (unchanged behaviour)', () => {
    const result = computeStatement(input());
    if (!result.ok) throw new Error('unexpected problems');
    expect(result.tenancies[1]?.totalShare).toBe(60000);
    expect(result.tenancies[1]?.excludedByLease).toEqual([]);
    expect(result.landlordTotal).toBe(0);
  });
});

describe('consumption per tenancy (T-22.13a, § 9b HeizkostenV)', () => {
  // u1: A until 30.06., C from 01.07.; u2: B all year. Interim reading on the change in u1.
  const input = (
    readings: { party: PartyRef; value: number }[],
    amount = 100000,
    consumptionPercent?: number,
  ) => ({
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
    costItems: [
      makeCostItem({
        id: 'h',
        amount,
        category: 'heizung',
        key: {
          type: 'consumptionByParty',
          readings,
          ...(consumptionPercent === undefined ? {} : { consumptionPercent }),
        },
      }),
    ],
  });
  const t = (tenancyId: string): PartyRef => ({ kind: 'tenancy', tenancyId });

  it('readings are the weights, not multiplied by days (hand-calculated)', () => {
    // 1.000,00 € over readings 200 / 300 / 500 → 200,00 / 300,00 / 500,00, although A and C each
    // lived in u1 for only half the year
    const result = computeStatement(
      input([
        { party: t('A'), value: 200 },
        { party: t('C'), value: 300 },
        { party: t('B'), value: 500 },
      ]),
    );
    if (!result.ok) throw new Error('unexpected problems');
    expect(result.tenancies.map((s) => [s.tenancy.id, s.totalShare])).toEqual([
      ['A', 20000],
      ['C', 30000],
      ['B', 50000],
    ]);
    expect(result.rulesUsed).toContain('LR-12');
  });

  it('equal readings: leftover cent goes to the first reading', () => {
    // 100,00 € / 3 = 33,333… → 33,34 · 33,33 · 33,33
    const result = computeStatement(
      input(
        [
          { party: t('A'), value: 1 },
          { party: t('C'), value: 1 },
          { party: t('B'), value: 1 },
        ],
        10000,
      ),
    );
    if (!result.ok) throw new Error('unexpected problems');
    expect(result.tenancies.map((s) => s.totalShare)).toEqual([3334, 3333, 3333]);
  });

  it('a billed tenancy without a reading, or a reading for an unknown tenancy, is a problem', () => {
    const result = computeStatement(
      input([
        { party: t('A'), value: 200 },
        { party: t('B'), value: 500 },
        { party: t('X'), value: 1 },
      ]),
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.problems.map((p) => p.problem)).toEqual([
      { kind: 'readingUnknownTenancy', tenancyId: 'X' },
      { kind: 'readingMissing', tenancyId: 'C' },
    ]);
  });

  it('with a percentage: readings for that part, the rest by area × days (T-44b, hand-calculated)', () => {
    // 1.000,00 € at 70 %: consumption part 700,00 by readings 200/300/500 → 140,00/210,00/350,00.
    // Area part 300,00 by m²-days: A 60 m² × 181 d = 1.086.000, C 60 m² × 184 d = 1.104.000,
    // B 40 m² × 365 d = 1.460.000 of 3.650.000 → 89,26027… / 90,73972… / 120,00 → floors
    // 89,26 + 90,73 + 120,00 = 299,99; the leftover cent goes to C (,9726 > ,0274) → 90,74.
    const result = computeStatement(
      input(
        [
          { party: t('A'), value: 200 },
          { party: t('C'), value: 300 },
          { party: t('B'), value: 500 },
        ],
        100000,
        70,
      ),
    );
    if (!result.ok) throw new Error('unexpected problems');
    expect(result.tenancies.map((s) => [s.tenancy.id, s.totalShare])).toEqual([
      ['A', 22926],
      ['C', 30074],
      ['B', 47000],
    ]);
    const parts = result.tenancies[0]?.lines[0]?.parts;
    expect(parts?.map((p) => [p.basis, p.partTotal, p.amount])).toEqual([
      ['reading', 70000, 14000],
      ['area', 30000, 8926],
    ]);
  });

  it('100 % equals the readings-only split, 0 % equals the area key (property)', () => {
    fc.assert(
      fc.property(
        fc
          .tuple(fc.nat(10_000), fc.nat(10_000), fc.nat(10_000))
          .filter(([a, c, b]) => a + c + b > 0),
        fc.integer({ min: 0, max: 10_000_000 }),
        ([a, c, b], amount) => {
          const readings = [
            { party: t('A'), value: a },
            { party: t('C'), value: c },
            { party: t('B'), value: b },
          ];
          const totals = (r: ReturnType<typeof computeStatement>) => {
            if (!r.ok) throw new Error('unexpected problems');
            return r.tenancies.map((s) => s.totalShare);
          };
          expect(totals(computeStatement(input(readings, amount, 100)))).toEqual(
            totals(computeStatement(input(readings, amount))),
          );
          const byArea = input(readings, amount);
          const areaItem = byArea.costItems[0];
          if (!areaItem) throw new Error('no item');
          expect(totals(computeStatement(input(readings, amount, 0)))).toEqual(
            totals(
              computeStatement({ ...byArea, costItems: [{ ...areaItem, key: { type: 'area' } }] }),
            ),
          );
        },
      ),
    );
  });

  it('with a percentage the parts always sum to the item (property)', () => {
    fc.assert(
      fc.property(
        fc
          .tuple(fc.nat(10_000), fc.nat(10_000), fc.nat(10_000))
          .filter(([a, c, b]) => a + c + b > 0),
        fc.integer({ min: -1_000_000, max: 10_000_000 }),
        fc.integer({ min: 0, max: 100 }),
        ([a, c, b], amount, percent) => {
          const result = computeStatement(
            input(
              [
                { party: t('A'), value: a },
                { party: t('C'), value: c },
                { party: t('B'), value: b },
              ],
              amount,
              percent,
            ),
          );
          if (!result.ok) throw new Error('unexpected problems');
          const sum = result.tenancies.reduce((acc, s) => acc + s.totalShare, 0);
          expect(sum + result.landlordTotal).toBe(amount);
        },
      ),
    );
  });

  it('all readings zero is a problem', () => {
    const result = computeStatement(
      input([
        { party: t('A'), value: 0 },
        { party: t('C'), value: 0 },
        { party: t('B'), value: 0 },
      ]),
    );
    expect(result.ok).toBe(false);
  });
});
