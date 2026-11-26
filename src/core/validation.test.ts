import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { addDays, interval, isoDate } from './dates';
import type { StatementInput } from './domain';
import { BETRKV_CATEGORIES } from './legal/constants';
import { cents } from './money';
import {
  amountsByCategory,
  canFinalize,
  statementDeadline,
  validateStatement,
  type ValidationIssue,
} from './validation';
import {
  arbUnitTenancies,
  makeCostItem,
  makeProperty,
  makeTenancy,
  year,
} from '../../tests/builders';

const d = isoDate;
const ALL = BETRKV_CATEGORIES.map((c) => c.key);
const today = d('2026-03-01');

function base(): StatementInput {
  return {
    property: {
      ...makeProperty([
        { id: 'u1', areaCentiM2: 6000 },
        { id: 'u2', areaCentiM2: 4000 },
      ]),
      // A complete statement has a sender (T-54.1).
      landlord: {
        name: 'Erika Vermieterin',
        street: 'Musterstraße 1',
        zip: '12345',
        city: 'Musterstadt',
      },
    },
    period: year(2025),
    tenancies: [
      // A complete statement has the lease categories recorded (T-54.7).
      makeTenancy({
        id: 'A',
        unitId: 'u1',
        start: '2020-01-01',
        advances: 10000,
        agreedCategories: ALL,
      }),
      makeTenancy({
        id: 'B',
        unitId: 'u2',
        start: '2020-01-01',
        advances: 10000,
        agreedCategories: ALL,
      }),
    ],
    costItems: [makeCostItem({ id: 'gs', amount: 50000, label: 'Grundsteuer' })],
  };
}

const codes = (issues: readonly ValidationIssue[]) => issues.map((i) => i.code);

describe('a clean statement', () => {
  it('only has the deadline info and can be finalised', () => {
    const issues = validateStatement(base(), { today });
    expect(codes(issues)).toEqual(['deadline.info']);
    expect(issues[0]?.message).toContain('31.12.2026');
    expect(canFinalize(issues)).toBe(true);
  });
});

describe('sender (T-54.1)', () => {
  it('a missing sender is an error that blocks finalising', () => {
    const property = { ...base().property };
    delete property.landlord;
    const issues = validateStatement({ ...base(), property }, { today });
    expect(codes(issues)).toContain('property.noSender');
    expect(canFinalize(issues)).toBe(false);
  });
});

describe('lease categories (T-54.7, LR-01)', () => {
  it('warns per billed tenancy without a recorded list, not for own use', () => {
    const input = base();
    const [a, b] = input.tenancies;
    if (!a || !b) throw new Error('fixture');
    const withoutList = { ...a };
    delete withoutList.agreedCategories;
    const ownUse = { ...b, ownUse: true };
    delete ownUse.agreedCategories;
    const issues = validateStatement({ ...input, tenancies: [withoutList, ownUse] }, { today });
    const warnings = issues.filter((i) => i.code === 'tenancy.leaseCategoriesUnknown');
    expect(warnings.map((w) => [w.severity, w.tenancyId, w.rules])).toEqual([
      ['warn', 'A', ['LR-01']],
    ]);
  });
});

describe('period (LR-02)', () => {
  it('error if longer than 12 months', () => {
    const issues = validateStatement(
      { ...base(), period: interval(d('2025-01-01'), d('2026-01-01')) },
      { today },
    );
    expect(codes(issues)).toContain('period.tooLong');
    expect(canFinalize(issues)).toBe(false);
  });

  it('info if shorter than 12 months; a Feb-29 year is not too long', () => {
    expect(
      codes(
        validateStatement(
          { ...base(), period: interval(d('2025-03-01'), d('2025-12-31')) },
          { today },
        ),
      ),
    ).toContain('period.shorterThanYear');
    const leap = validateStatement(
      { ...base(), period: interval(d('2024-02-29'), d('2025-02-28')) },
      { today },
    );
    expect(codes(leap)).not.toContain('period.tooLong');
    expect(codes(leap)).not.toContain('period.shorterThanYear');
  });
});

describe('deadline (LR-03)', () => {
  it('computes the end of the 12th month after the period end', () => {
    expect(statementDeadline(year(2025))).toBe('2026-12-31');
    expect(statementDeadline(interval(d('2024-07-16'), d('2025-07-15')))).toBe('2026-07-15'); // conservative reading (T-22.6)
    expect(statementDeadline(interval(d('2023-03-01'), d('2024-02-29')))).toBe('2025-02-28');
    expect(statementDeadline(interval(d('2024-02-01'), d('2025-01-31')))).toBe('2026-01-31');
    expect(statementDeadline(interval(d('2024-12-01'), d('2025-11-30')))).toBe('2026-11-30');
  });

  it('warns from two months before the deadline and after it', () => {
    expect(codes(validateStatement(base(), { today: d('2026-10-30') }))).toContain('deadline.info');
    expect(codes(validateStatement(base(), { today: d('2026-10-31') }))).toContain('deadline.soon');
    expect(codes(validateStatement(base(), { today: d('2026-12-31') }))).toContain('deadline.soon');
    const passed = validateStatement(base(), { today: d('2027-01-01') });
    expect(codes(passed)).toContain('deadline.passed');
    expect(canFinalize(passed)).toBe(true); // a credit must still be paid out
    // base() ends in Guthaben for both tenancies → no Nachzahlung flag
    expect(codes(passed)).not.toContain('deadline.nachzahlungExcluded');
  });

  it('after the deadline flags each tenancy with a Nachzahlung (T-22.14)', () => {
    // 3600,00 € by area 60:40 → A 2160,00, B 1440,00; advances 1200,00 each
    // → A owes 960,00, B owes 240,00
    const input = {
      ...base(),
      costItems: [makeCostItem({ id: 'gs', amount: 360000, label: 'Grundsteuer' })],
    };
    const late = validateStatement(input, { today: d('2027-01-01') });
    const flagged = late.filter((i) => i.code === 'deadline.nachzahlungExcluded');
    expect(flagged.map((i) => i.tenancyId)).toEqual(['A', 'B']);
    expect(flagged[0]?.message).toContain('960,00 €');
    expect(flagged[0]?.severity).toBe('warn');
    const onTime = validateStatement(input, { today: d('2026-12-31') });
    expect(codes(onTime)).not.toContain('deadline.nachzahlungExcluded');
  });

  it('a period that has not ended yet is an error (T-22.14)', () => {
    for (const today of [d('2025-06-30'), d('2025-12-31')]) {
      const issues = validateStatement(base(), { today });
      expect(codes(issues)).toContain('period.notEnded');
      expect(codes(issues)).not.toContain('deadline.info');
      expect(canFinalize(issues)).toBe(false);
    }
    expect(codes(validateStatement(base(), { today: d('2026-01-01') }))).not.toContain(
      'period.notEnded',
    );
  });
});

describe('cost items', () => {
  const withItems = (...items: ReturnType<typeof makeCostItem>[]) => ({
    ...base(),
    costItems: items,
  });

  it('non-allocatable category → info (LR-05)', () => {
    const issues = validateStatement(
      withItems(
        makeCostItem({ id: 'v', amount: 1, category: 'verwaltung', label: 'Verwaltergebühr' }),
      ),
      { today },
    );
    expect(codes(issues)).toContain('cost.nonAllocatable');
    expect(codes(issues)).not.toContain('cost.looksNonAllocatable');
  });

  it.each([
    'Reparatur Heizung',
    'Instandhaltungsrücklage',
    'Kontoführungsgebühr',
    'WEG-Verwaltung',
  ])('label %j in an allocatable category → warn (LR-05)', (label) => {
    expect(
      codes(validateStatement(withItems(makeCostItem({ id: 'x', amount: 1, label })), { today })),
    ).toContain('cost.looksNonAllocatable');
  });

  it('not agreed in lease → info', () => {
    expect(
      codes(
        validateStatement(withItems(makeCostItem({ id: 'x', amount: 1, agreedInLease: false })), {
          today,
        }),
      ),
    ).toContain('cost.notAgreedInLease');
  });

  it('Nr. 15 and Nr. 17 need confirmation (LR-01)', () => {
    const issues = validateStatement(
      withItems(
        makeCostItem({ id: 'tv', amount: 1, category: 'antenne_breitband', label: 'Kabel' }),
        makeCostItem({ id: 'so', amount: 1, category: 'sonstige', label: 'Dachrinnenreinigung' }),
      ),
      { today },
    );
    expect(codes(issues)).toEqual(
      expect.arrayContaining(['cost.antennaBroadband', 'cost.otherCosts']),
    );
  });

  it('zero and negative amounts', () => {
    const issues = validateStatement(
      withItems(makeCostItem({ id: 'z', amount: 0 }), makeCostItem({ id: 'n', amount: -500 })),
      { today },
    );
    expect(codes(issues)).toEqual(expect.arrayContaining(['cost.zero', 'cost.negative']));
  });

  it('heating not by consumption → warn; share outside 50–70 % → warn (LR-07)', () => {
    const issues = validateStatement(
      withItems(
        makeCostItem({
          id: 'h1',
          amount: 100,
          category: 'heizung',
          label: 'Heizung',
          key: { type: 'area' },
        }),
        makeCostItem({
          id: 'h2',
          amount: 100,
          category: 'warmwasser',
          label: 'Warmwasser',
          key: { type: 'consumption', byUnit: { u1: 1, u2: 1 } },
          consumptionSharePercent: 80,
        }),
        makeCostItem({
          id: 'h3',
          amount: 100,
          category: 'heizung',
          label: 'Heizung 2',
          key: { type: 'consumption', byUnit: { u1: 1, u2: 1 } },
          consumptionSharePercent: 70,
        }),
      ),
      { today },
    );
    expect(
      issues.filter((i) => i.code === 'cost.heatingNotByConsumption').map((i) => i.costItemId),
    ).toEqual(['h1']);
    expect(
      issues.filter((i) => i.code === 'cost.heatingShareOutOfRange').map((i) => i.costItemId),
    ).toEqual(['h2']);
    // Pure consumption key on heating: the fixed-cost part is missing (T-22.3)
    expect(
      issues.filter((i) => i.code === 'cost.heatingPureConsumption').map((i) => i.costItemId),
    ).toEqual(['h2', 'h3']);
  });

  it('heatingSplit key: no pure-consumption warning, share checked against 50–70 (T-22.3)', () => {
    const split = (id: string, consumptionPercent: number) =>
      makeCostItem({
        id,
        amount: 100,
        category: 'heizung',
        label: 'Heizung',
        key: { type: 'heatingSplit', consumptionPercent, byUnit: { u1: 1, u2: 1 } },
      });
    const issues = validateStatement(withItems(split('ok', 70), split('high', 80)), { today });
    const byCode = (code: string) => issues.filter((i) => i.code === code).map((i) => i.costItemId);
    expect(byCode('cost.heatingPureConsumption')).toEqual([]);
    expect(byCode('cost.heatingNotByConsumption')).toEqual([]);
    expect(byCode('cost.heatingShareOutOfRange')).toEqual(['high']);
  });

  it('interim reading with a percentage: no pure-consumption warning, share checked (T-44b)', () => {
    const reading = (id: string, consumptionPercent?: number) =>
      makeCostItem({
        id,
        amount: 100,
        category: 'heizung',
        label: 'Heizung',
        key: {
          type: 'consumptionByParty',
          readings: [{ party: { kind: 'landlord' }, value: 1 }],
          ...(consumptionPercent === undefined ? {} : { consumptionPercent }),
        },
      });
    const issues = validateStatement(
      withItems(reading('ok', 60), reading('low', 40), reading('pure')),
      { today },
    );
    const byCode = (code: string) => issues.filter((i) => i.code === code).map((i) => i.costItemId);
    expect(byCode('cost.heatingPureConsumption')).toEqual(['pure']);
    expect(byCode('cost.heatingShareOutOfRange')).toEqual(['low']);
  });

  it('year-over-year: more than doubled → warn', () => {
    const input = withItems(makeCostItem({ id: 'g', amount: 20001, category: 'grundsteuer' }));
    expect(
      codes(
        validateStatement(input, {
          today,
          previousAmountsByCategory: { grundsteuer: cents(10000) },
        }),
      ),
    ).toContain('cost.yearOverYearJump');
    expect(
      codes(
        validateStatement(input, {
          today,
          previousAmountsByCategory: { grundsteuer: cents(10001) },
        }),
      ),
    ).not.toContain('cost.yearOverYearJump');
  });

  it('year-over-year compares category totals and flags drops and missing categories (T-22.16)', () => {
    const yoy = (
      previous: Partial<Record<string, number>>,
      ...items: ReturnType<typeof makeCostItem>[]
    ) =>
      validateStatement(withItems(...items), {
        today,
        previousAmountsByCategory: previous as never,
      });
    // Two items of 120,00 each: neither alone doubles 100,00, the sum 240,00 does
    const split = [
      makeCostItem({ id: 'g1', amount: 12000, category: 'grundsteuer' }),
      makeCostItem({ id: 'g2', amount: 12000, category: 'grundsteuer' }),
    ];
    expect(codes(yoy({ grundsteuer: 10000 }, ...split))).toContain('cost.yearOverYearJump');
    // Drop below half: 49,99 vs 100,00 → warn; exactly half → no warning
    const drop = (amount: number) =>
      codes(
        yoy({ grundsteuer: 10000 }, makeCostItem({ id: 'g', amount, category: 'grundsteuer' })),
      );
    expect(drop(4999)).toContain('cost.yearOverYearDrop');
    expect(drop(5000)).not.toContain('cost.yearOverYearDrop');
    // A category from last year that is missing entirely
    const missing = yoy(
      { grundsteuer: 10000, wasserversorgung: 30000 },
      makeCostItem({ id: 'g', amount: 10000, category: 'grundsteuer' }),
    );
    const flagged = missing.filter((i) => i.code === 'cost.yearOverYearMissing');
    expect(flagged).toHaveLength(1);
    expect(flagged[0]?.message).toContain('Wasserversorgung');
    expect(flagged[0]?.severity).toBe('warn');
  });

  it('consumption share on a non-heating item → warn (T-22.16)', () => {
    const issues = validateStatement(
      withItems(
        makeCostItem({
          id: 'w',
          amount: 100,
          category: 'wasserversorgung',
          consumptionSharePercent: 70,
        }),
        makeCostItem({
          id: 'h',
          amount: 100,
          category: 'heizung',
          key: { type: 'heatingSplit', consumptionPercent: 70, byUnit: { u1: 1, u2: 1 } },
          consumptionSharePercent: 70,
        }),
      ),
      { today },
    );
    expect(
      issues.filter((i) => i.code === 'cost.consumptionShareIgnored').map((i) => i.costItemId),
    ).toEqual(['w']);
  });

  it('no cost items → error', () => {
    const issues = validateStatement({ ...base(), costItems: [] }, { today });
    expect(codes(issues)).toContain('cost.none');
    expect(canFinalize(issues)).toBe(false);
  });
});

describe('structure and calculation problems', () => {
  it('overlapping tenancies → error', () => {
    const input = base();
    const issues = validateStatement(
      {
        ...input,
        tenancies: [
          ...input.tenancies,
          makeTenancy({ id: 'C', unitId: 'u1', start: '2025-05-01' }),
        ],
      },
      { today },
    );
    expect(codes(issues)).toContain('tenancy.overlap');
    expect(issues[0]?.severity).toBe('error'); // errors are sorted first
  });

  it('unknown unit → error', () => {
    const input = base();
    const issues = validateStatement(
      { ...input, tenancies: [makeTenancy({ id: 'X', unitId: 'ghost', start: '2025-01-01' })] },
      { today },
    );
    expect(codes(issues)).toContain('tenancy.unknownUnit');
  });

  it('key problems → errors', () => {
    const input = base();
    const issues = validateStatement(
      {
        ...input,
        costItems: [
          makeCostItem({ id: 'm', amount: 1, key: { type: 'mea' } }),
          makeCostItem({
            id: 'c',
            amount: 1,
            key: { type: 'consumption', byUnit: { u1: 1, ghost: 2 } },
          }),
          makeCostItem({
            id: 'f',
            amount: 100,
            key: {
              type: 'fixedAmounts',
              amounts: [{ party: { kind: 'tenancy', tenancyId: 'nobody' }, amount: 99 }],
            },
          }),
        ],
      },
      { today },
    );
    expect(codes(issues)).toEqual(
      expect.arrayContaining([
        'key.missingMea',
        'key.unknownUnit',
        'key.missingUnitValue',
        'key.fixedAmountsUnknownTenancy',
        'key.fixedAmountsMismatch',
      ]),
    );
  });

  it('persons key in an empty building → error; with vacancy → info (LR-11)', () => {
    const input = base();
    const empty = validateStatement(
      {
        ...input,
        tenancies: [],
        costItems: [makeCostItem({ id: 'p', amount: 1, key: { type: 'persons' } })],
      },
      { today },
    );
    expect(codes(empty)).toEqual(expect.arrayContaining(['key.allZero', 'tenancy.none']));

    const vacancy = validateStatement(
      {
        ...input,
        tenancies: [makeTenancy({ id: 'A', unitId: 'u1', start: '2020-01-01', advances: 1 })],
        costItems: [makeCostItem({ id: 'p', amount: 1, key: { type: 'persons' } })],
      },
      { today },
    );
    expect(codes(vacancy)).toContain('key.personsWithVacancy');
  });

  it('tenancy without advances → info', () => {
    const input = base();
    const t = makeTenancy({ id: 'A', unitId: 'u1', start: '2020-01-01' });
    const issues = validateStatement(
      { ...input, tenancies: [{ ...t, advancePayments: [] }] },
      { today },
    );
    expect(codes(issues)).toContain('tenancy.noAdvances');
  });

  it('MEA sum different from the declared total → warn', () => {
    const property = makeProperty(
      [
        { id: 'u1', mea: 300 },
        { id: 'u2', mea: 200 },
      ],
      1000,
    );
    const issues = validateStatement(
      {
        ...base(),
        property,
        costItems: [makeCostItem({ id: 'm', amount: 1, key: { type: 'mea' } })],
      },
      { today },
    );
    expect(codes(issues)).toContain('property.meaSumMismatch');
  });
});

describe('review findings 9 and 10 (T-22.9, T-22.10)', () => {
  const heating = (amounts: { party: object; amount: number }[], amount: number) =>
    makeCostItem({
      id: 'h',
      amount,
      category: 'heizung',
      label: 'Heizung',
      key: { type: 'fixedAmounts', amounts } as never,
    });

  it('negative parts in a positive provider result → error', () => {
    const input = {
      ...base(),
      costItems: [
        heating(
          [
            { party: { kind: 'tenancy', tenancyId: 'A' }, amount: 5000 },
            { party: { kind: 'landlord' }, amount: -4000 },
          ],
          1000,
        ),
      ],
    };
    const issues = validateStatement(input, { today });
    expect(codes(issues)).toContain('key.fixedAmountsSign');
    expect(canFinalize(issues)).toBe(false);
  });

  it('vacancy without a landlord amount in a provider result → warn', () => {
    const input = {
      ...base(),
      tenancies: [makeTenancy({ id: 'A', unitId: 'u1', start: '2020-01-01', advances: 1 })],
      costItems: [heating([{ party: { kind: 'tenancy', tenancyId: 'A' }, amount: 1000 }], 1000)],
    };
    expect(codes(validateStatement(input, { today }))).toContain('key.fixedAmountsNoVacancyShare');
  });

  it('manual heating split with a tenant change in a unit → warn (T-49.9, LR-12)', () => {
    const split = makeCostItem({
      id: 's',
      amount: 1000,
      category: 'heizung',
      label: 'Heizung selbst',
      key: { type: 'heatingSplit', consumptionPercent: 70, byUnit: { u1: 10, u2: 10 } } as never,
    });
    const noChange = { ...base(), costItems: [split] };
    expect(codes(validateStatement(noChange, { today }))).not.toContain(
      'cost.heatingSplitTenantChange',
    );
    const change = {
      ...base(),
      tenancies: [
        makeTenancy({ id: 'A', unitId: 'u1', start: '2020-01-01', end: '2025-06-30', advances: 1 }),
        makeTenancy({ id: 'A2', unitId: 'u1', start: '2025-07-01', advances: 1 }),
        makeTenancy({ id: 'B', unitId: 'u2', start: '2020-01-01', advances: 1 }),
      ],
      costItems: [split],
    };
    const issue = validateStatement(change, { today }).find(
      (i) => i.code === 'cost.heatingSplitTenantChange',
    );
    expect(issue?.message).toMatch(/„u1“|hat der Mieter gewechselt/);
    expect(issue?.rules).toEqual(['LR-12']);
  });

  it('a billed tenancy without an entry in a provider result → error (T-49.3)', () => {
    const input = {
      ...base(),
      costItems: [heating([{ party: { kind: 'tenancy', tenancyId: 'A' }, amount: 1000 }], 1000)],
    };
    const issues = validateStatement(input, { today });
    const missing = issues.filter((i) => i.code === 'key.fixedAmountsMissingTenancy');
    expect(missing.map((i) => i.tenancyId)).toEqual(['B']);
    expect(canFinalize(issues)).toBe(false);
    // An explicit 0 is a valid entry.
    const withZero = {
      ...input,
      costItems: [
        heating(
          [
            { party: { kind: 'tenancy', tenancyId: 'A' }, amount: 1000 },
            { party: { kind: 'tenancy', tenancyId: 'B' }, amount: 0 },
          ],
          1000,
        ),
      ],
    };
    expect(codes(validateStatement(withZero, { today }))).not.toContain(
      'key.fixedAmountsMissingTenancy',
    );
  });

  it('provider results: missing-entry errors match exactly the billed tenancies left out (property)', () => {
    fc.assert(
      fc.property(fc.subarray(['A', 'B']), (present) => {
        const amounts = present.map((id) => ({
          party: { kind: 'tenancy' as const, tenancyId: id },
          amount: 500,
        }));
        const input = {
          ...base(),
          costItems: [
            heating(
              [
                ...amounts,
                { party: { kind: 'landlord' as const }, amount: 1000 - 500 * present.length },
              ],
              1000,
            ),
          ],
        };
        const flagged = validateStatement(input, { today })
          .filter((i) => i.code === 'key.fixedAmountsMissingTenancy')
          .map((i) => i.tenancyId)
          .sort();
        expect(flagged).toEqual(['A', 'B'].filter((id) => !present.includes(id)));
      }),
    );
  });

  it('no vacancy warning when there is no vacancy', () => {
    const input = {
      ...base(),
      costItems: [
        heating(
          [
            { party: { kind: 'tenancy', tenancyId: 'A' }, amount: 600 },
            { party: { kind: 'tenancy', tenancyId: 'B' }, amount: 400 },
          ],
          1000,
        ),
      ],
    };
    expect(codes(validateStatement(input, { today }))).not.toContain(
      'key.fixedAmountsNoVacancyShare',
    );
  });

  it('§ 35a labour above the item amount → error (LR-09)', () => {
    const input = {
      ...base(),
      costItems: [
        makeCostItem({
          id: 'g',
          amount: 10000,
          category: 'gartenpflege',
          label: 'Garten',
          householdServicesLabour: 50000,
        }),
      ],
    };
    const issues = validateStatement(input, { today });
    expect(issues.find((i) => i.code === 'cost.labourExceedsAmount')?.rules).toEqual(['LR-09']);
  });
});

describe('Nr. 15 warning depends on the period (review finding 7, T-22.7)', () => {
  const tv = makeCostItem({
    id: 'tv',
    amount: 100,
    category: 'antenne_breitband',
    label: 'Kabel-TV',
  });
  const run = (start: string, end: string) =>
    validateStatement(
      { ...base(), period: interval(d(start), d(end)), costItems: [tv] },
      { today: d('2024-03-01') },
    );

  it('after the cut-off', () => {
    const issue = run('2025-01-01', '2025-12-31').find((i) => i.code === 'cost.antennaBroadband');
    expect(issue?.message).toContain('Seit dem 01.07.2024');
  });

  it('spanning the cut-off', () => {
    expect(codes(run('2024-01-01', '2024-12-31'))).toContain('cost.antennaBroadbandSplit');
  });

  it('before the cut-off does not claim the fees are forbidden', () => {
    const issue = run('2023-01-01', '2023-12-31').find(
      (i) => i.code === 'cost.antennaBroadbandOld',
    );
    expect(issue?.message).toContain('durften');
    expect(issue?.message).toContain('01.12.2021');
  });
});

describe('tenancy checks (T-22.16)', () => {
  it('tenant with 0 persons on a persons key → warn', () => {
    const input = {
      ...base(),
      tenancies: [
        makeTenancy({ id: 'A', unitId: 'u1', start: '2020-01-01', persons: 0, advances: 10000 }),
        makeTenancy({ id: 'B', unitId: 'u2', start: '2020-01-01', advances: 10000 }),
      ],
    };
    const withPersonsKey = {
      ...input,
      costItems: [makeCostItem({ id: 'm', amount: 10000, key: { type: 'persons' } })],
    };
    const flagged = validateStatement(withPersonsKey, { today }).filter(
      (i) => i.code === 'key.personsZeroTenant',
    );
    expect(flagged.map((i) => i.tenancyId)).toEqual(['A']);
    // Area key only: the 0 persons do not matter
    expect(codes(validateStatement(input, { today }))).not.toContain('key.personsZeroTenant');
  });

  it('tenancy entirely outside the period → info; own use outside the period → nothing', () => {
    const input = {
      ...base(),
      tenancies: [
        ...base().tenancies,
        makeTenancy({
          id: 'old',
          unitId: 'u1',
          start: '2018-01-01',
          end: '2019-12-31',
          advances: 0,
        }),
        makeTenancy({
          id: 'own',
          unitId: 'u2',
          start: '2018-01-01',
          end: '2019-12-31',
          advances: 0,
          ownUse: true,
        }),
      ],
    };
    const flagged = validateStatement(input, { today }).filter(
      (i) => i.code === 'tenancy.outsidePeriod',
    );
    expect(flagged.map((i) => i.tenancyId)).toEqual(['old']);
    expect(flagged[0]?.severity).toBe('info');
  });
});

describe('lease-agreed categories (T-22.4)', () => {
  it('reports each share the landlord bears because of the lease', () => {
    const input = {
      ...base(),
      tenancies: [
        makeTenancy({ id: 'A', unitId: 'u1', start: '2020-01-01', advances: 10000 }),
        makeTenancy({
          id: 'B',
          unitId: 'u2',
          start: '2020-01-01',
          advances: 10000,
          agreedCategories: ['wasserversorgung'],
        }),
      ],
    };
    const flagged = validateStatement(input, { today }).filter(
      (i) => i.code === 'lease.categoryNotAgreed',
    );
    // Grundsteuer 500,00 € by area 60:40 → B's 200,00 € go to the landlord
    expect(flagged).toHaveLength(1);
    expect(flagged[0]).toMatchObject({ severity: 'info', tenancyId: 'B', costItemId: 'gs' });
    expect(flagged[0]?.message).toContain('200,00 €');
  });
});

describe('readable messages (T-22.15)', () => {
  const find = (issues: readonly ValidationIssue[], code: string) =>
    issues.find((i) => i.code === code);

  it('overlap names the unit and both tenants, not ids', () => {
    const input = {
      ...base(),
      tenancies: [
        ...base().tenancies,
        makeTenancy({ id: 'C', unitId: 'u1', start: '2025-03-01', end: '2025-04-30' }),
      ],
    };
    const issue = find(validateStatement(input, { today }), 'tenancy.overlap');
    expect(issue?.message).toContain('„Einheit u1“');
    expect(issue?.message).toContain('Mieter A');
    expect(issue?.message).toContain('Mieter C');
  });

  it('"nobody has a share" explains the key that was used', () => {
    const noPersons = {
      ...base(),
      tenancies: [
        makeTenancy({ id: 'A', unitId: 'u1', start: '2020-01-01', persons: 0 }),
        makeTenancy({ id: 'B', unitId: 'u2', start: '2020-01-01', persons: 0 }),
      ],
      costItems: [makeCostItem({ id: 'm', amount: 100, key: { type: 'persons' } })],
    };
    expect(find(validateStatement(noPersons, { today }), 'key.allZero')?.message).toContain(
      'keine Einheit Personen',
    );
    const noConsumption = {
      ...base(),
      costItems: [
        makeCostItem({
          id: 'w',
          amount: 100,
          key: { type: 'consumption', byUnit: { u1: 0, u2: 0 } },
        }),
      ],
    };
    expect(find(validateStatement(noConsumption, { today }), 'key.allZero')?.message).toContain(
      'Verbrauchswerte sind 0',
    );
  });

  it('missing key value names the unit', () => {
    const input = {
      ...base(),
      costItems: [
        makeCostItem({ id: 'w', amount: 100, key: { type: 'consumption', byUnit: { u1: 5 } } }),
      ],
    };
    expect(find(validateStatement(input, { today }), 'key.missingUnitValue')?.message).toContain(
      '„Einheit u2“',
    );
  });

  it('an item not agreed in the lease is a warning with its amount (landlord loses money)', () => {
    const input = {
      ...base(),
      costItems: [makeCostItem({ id: 'x', amount: 12345, agreedInLease: false })],
    };
    const issue = find(validateStatement(input, { today }), 'cost.notAgreedInLease');
    expect(issue?.severity).toBe('warn');
    expect(issue?.message).toContain('123,45 €');
  });
});

describe('readings per tenancy (T-22.13a)', () => {
  it('missing reading names the tenant; heating by readings gets the pure-consumption warning', () => {
    const input = {
      ...base(),
      costItems: [
        makeCostItem({
          id: 'h',
          amount: 100000,
          category: 'heizung',
          key: {
            type: 'consumptionByParty',
            readings: [{ party: { kind: 'tenancy', tenancyId: 'A' }, value: 10 }],
          },
        }),
      ],
    };
    const issues = validateStatement(input, { today });
    const missing = issues.find((i) => i.code === 'key.readingMissing');
    expect(missing?.message).toContain('Mieter B');
    expect(missing?.severity).toBe('error');
    expect(codes(issues)).toContain('cost.heatingPureConsumption');
    expect(codes(issues)).not.toContain('cost.heatingNotByConsumption');
  });

  it('two readings for the same party are rejected by the schema', () => {
    expect(() =>
      makeCostItem({
        id: 'h',
        amount: 100,
        key: {
          type: 'consumptionByParty',
          readings: [
            { party: { kind: 'landlord' }, value: 1 },
            { party: { kind: 'landlord' }, value: 2 },
          ],
        },
      }),
    ).toThrow();
  });
});

describe('validateStatement properties (T-22.11)', () => {
  const period = { start: d('2023-07-01'), end: d('2024-06-30') };
  const arbKey = fc.constantFrom(
    { type: 'area' as const },
    { type: 'persons' as const },
    { type: 'units' as const },
    { type: 'consumption' as const, byUnit: { u1: 3, u2: 0 } },
    { type: 'heatingSplit' as const, consumptionPercent: 80, byUnit: { u1: 0, u2: 0 } },
  );
  const arbItem = fc.record({
    amount: fc.integer({ min: -100_000, max: 1_000_000 }),
    key: arbKey,
    category: fc.constantFrom(
      'grundsteuer',
      'heizung',
      'verwaltung',
      'antenne_breitband',
      'sonstige',
    ),
    agreedInLease: fc.boolean(),
    labour: fc.option(fc.nat(2_000_000)),
  });

  it('never throws; finalisable exactly when there is no error; errors come first', () => {
    fc.assert(
      fc.property(
        arbUnitTenancies('u1', period),
        arbUnitTenancies('u2', period),
        fc.array(arbItem, { maxLength: 5 }),
        fc.integer({ min: -400, max: 900 }),
        (t1, t2, items, offset) => {
          const input: StatementInput = {
            property: makeProperty([
              { id: 'u1', areaCentiM2: 5000 },
              { id: 'u2', areaCentiM2: 3000 },
            ]),
            period,
            tenancies: [...t1, ...t2],
            costItems: items.map((it, i) =>
              makeCostItem({
                id: `c${String(i)}`,
                amount: it.amount,
                key: it.key,
                category: it.category as never,
                agreedInLease: it.agreedInLease,
                ...(it.labour === null ? {} : { householdServicesLabour: it.labour }),
              }),
            ),
          };
          const issues = validateStatement(input, { today: addDays(period.end, offset) });
          const hasError = issues.some((i) => i.severity === 'error');
          expect(canFinalize(issues)).toBe(!hasError);
          const ranks = issues.map((i) => ({ error: 0, warn: 1, info: 2 })[i.severity]);
          expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
          for (const issue of issues) expect(issue.message.length).toBeGreaterThan(10);
          if (offset <= 0) expect(codes(issues)).toContain('period.notEnded');
        },
      ),
      { numRuns: 200 },
    );
  });
});

describe('amountsByCategory', () => {
  it('sums items per category, credits included', () => {
    expect(
      amountsByCategory([
        makeCostItem({ id: 'a', amount: 10000, category: 'grundsteuer' }),
        makeCostItem({ id: 'b', amount: 2500, category: 'aufzug' }),
        makeCostItem({ id: 'c', amount: -500, category: 'grundsteuer' }),
      ]),
    ).toEqual({ grundsteuer: 9500, aufzug: 2500 });
    expect(amountsByCategory([])).toEqual({});
  });

  it('the totals add up to the sum of all items (property)', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            amount: fc.integer({ min: -1_000_000, max: 1_000_000 }),
            category: fc.constantFrom('grundsteuer', 'aufzug', 'verwaltung'),
          }),
        ),
        (specs) => {
          const items = specs.map((s, i) => makeCostItem({ id: `c${String(i)}`, ...s }));
          const totals = Object.values(amountsByCategory(items)).reduce<number>(
            (a, b) => a + (b ?? 0),
            0,
          );
          expect(totals).toBe(specs.reduce((a, s) => a + s.amount, 0));
        },
      ),
    );
  });
});
