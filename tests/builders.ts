/**
 * Test data builders. All data is clearly fake (CLAUDE.md §7). Values go through the zod schemas so
 * tests exercise the same parsing as production.
 */
import fc from 'fast-check';
import {
  costItemSchema,
  propertySchema,
  tenancySchema,
  type CostItem,
  type CostItemInput,
  type Property,
  type Tenancy,
} from '../src/core/domain';
import {
  addDays,
  fromDayNumber,
  interval,
  isoDate,
  toDayNumber,
  type DateInterval,
} from '../src/core/dates';

export interface UnitSpec {
  id: string;
  areaCentiM2?: number;
  mea?: number;
}

export function makeProperty(units: readonly UnitSpec[], meaTotal?: number): Property {
  return propertySchema.parse({
    id: 'p1',
    name: 'Musterhaus',
    street: 'Musterstraße 1',
    zip: '12345',
    city: 'Musterstadt',
    ...(meaTotal === undefined ? {} : { meaTotal }),
    units: units.map((u) => ({
      id: u.id,
      label: `Einheit ${u.id}`,
      areaCentiM2: u.areaCentiM2 ?? 5000,
      ...(u.mea === undefined ? {} : { mea: u.mea }),
    })),
  });
}

export interface TenancySpec {
  id: string;
  unitId: string;
  start: string;
  end?: string | null;
  persons?: number | readonly { from: string; persons: number }[];
  advances?: number | readonly { from: string; monthly: number }[];
  ownUse?: boolean;
  agreedCategories?: string[];
}

export function makeTenancy(spec: TenancySpec): Tenancy {
  const persons =
    typeof spec.persons === 'object'
      ? spec.persons
      : [{ from: spec.start, persons: spec.persons ?? 1 }];
  const advances =
    typeof spec.advances === 'object'
      ? spec.advances
      : [{ from: spec.start, monthly: spec.advances ?? 0 }];
  return tenancySchema.parse({
    id: spec.id,
    unitId: spec.unitId,
    tenantNames: [`Mieter ${spec.id}`],
    start: spec.start,
    end: spec.end ?? null,
    personCounts: persons,
    advancePayments: advances,
    ...(spec.ownUse === undefined ? {} : { ownUse: spec.ownUse }),
    ...(spec.agreedCategories === undefined ? {} : { agreedCategories: spec.agreedCategories }),
  });
}

export function makeCostItem(
  spec: Partial<CostItemInput> & { id: string; amount: number },
): CostItem {
  return costItemSchema.parse({
    category: 'grundsteuer',
    label: `Kosten ${spec.id}`,
    key: { type: 'area' },
    agreedInLease: true,
    ...spec,
  });
}

export const year = (y: number): DateInterval =>
  interval(isoDate(`${y}-01-01`), isoDate(`${y}-12-31`));

/**
 * Arbitrary: for one unit within `period`, a list of non-overlapping tenancies with gaps (vacancy),
 * each with 1–3 person-count periods and 1–3 advance-payment periods.
 */
export function arbUnitTenancies(unitId: string, period: DateInterval): fc.Arbitrary<Tenancy[]> {
  const startDay = toDayNumber(period.start);
  const totalDays = toDayNumber(period.end) - startDay + 1;
  return fc
    .uniqueArray(fc.integer({ min: 1, max: totalDays - 1 }), { maxLength: 8 })
    .chain((cuts) => {
      const sorted = [...cuts].sort((a, b) => a - b);
      const bounds = [0, ...sorted, totalDays];
      const pieces: { from: number; to: number }[] = [];
      for (let i = 0; i + 1 < bounds.length; i++) {
        pieces.push({ from: bounds[i] ?? 0, to: (bounds[i + 1] ?? 0) - 1 });
      }
      return fc.tuple(
        ...pieces.map((piece) =>
          fc.record({
            occupied: fc.boolean(),
            persons: fc.array(fc.integer({ min: 0, max: 5 }), { minLength: 1, maxLength: 3 }),
            advances: fc.array(fc.integer({ min: 0, max: 50_000 }), { minLength: 1, maxLength: 3 }),
            piece: fc.constant(piece),
          }),
        ),
      );
    })
    .map((records) =>
      records
        .filter((r) => r.occupied)
        .map((r, index) => {
          const start = fromDayNumber(startDay + r.piece.from);
          const end = fromDayNumber(startDay + r.piece.to);
          const length = r.piece.to - r.piece.from + 1;
          const spread = <T>(values: readonly T[]) =>
            values
              .map((value, i) => ({ offset: Math.floor((i * length) / values.length), value }))
              .filter((x, i, all) => i === 0 || x.offset !== all[i - 1]?.offset);
          return makeTenancy({
            id: `${unitId}-t${String(index)}`,
            unitId,
            start,
            end,
            persons: spread(r.persons).map((x) => ({
              from: addDays(start, x.offset),
              persons: x.value,
            })),
            advances: spread(r.advances).map((x) => ({
              from: addDays(start, x.offset),
              monthly: x.value,
            })),
          });
        }),
    );
}
