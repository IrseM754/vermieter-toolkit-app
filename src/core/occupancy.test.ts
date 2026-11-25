import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { addDays, daysInclusive, interval, isoDate } from './dates';
import { buildOccupancy, findOccupancyProblems, OccupancyError } from './occupancy';
import { arbUnitTenancies, makeProperty, makeTenancy, year } from '../../tests/builders';

const d = isoDate;

describe('buildOccupancy examples', () => {
  it('a single full-year tenancy gives one segment', () => {
    const property = makeProperty([{ id: 'u1' }]);
    const tenancies = [makeTenancy({ id: 't1', unitId: 'u1', start: '2020-05-01', persons: 2 })];
    expect(buildOccupancy(property, tenancies, year(2024))).toEqual([
      {
        unitId: 'u1',
        start: '2024-01-01',
        end: '2024-12-31',
        days: 366,
        party: { kind: 'tenancy', tenancyId: 't1' },
        persons: 2,
      },
    ]);
  });

  it('a unit without tenancy is vacant all year (landlord, 0 persons)', () => {
    const property = makeProperty([{ id: 'u1' }]);
    expect(buildOccupancy(property, [], year(2025))).toEqual([
      {
        unitId: 'u1',
        start: '2025-01-01',
        end: '2025-12-31',
        days: 365,
        party: { kind: 'landlord' },
        persons: 0,
      },
    ]);
  });

  it('tenant change with a vacancy month in between', () => {
    const property = makeProperty([{ id: 'u1' }]);
    const tenancies = [
      makeTenancy({ id: 'new', unitId: 'u1', start: '2025-08-01', persons: 3 }),
      makeTenancy({ id: 'old', unitId: 'u1', start: '2019-01-01', end: '2025-06-30', persons: 1 }),
    ];
    const segments = buildOccupancy(property, tenancies, year(2025));
    expect(segments.map((s) => [s.start, s.end, s.party.kind, s.persons, s.days])).toEqual([
      ['2025-01-01', '2025-06-30', 'tenancy', 1, 181],
      ['2025-07-01', '2025-07-31', 'landlord', 0, 31],
      ['2025-08-01', '2025-12-31', 'tenancy', 3, 153],
    ]);
  });

  it('splits at person-count changes and ignores changes outside the period', () => {
    const property = makeProperty([{ id: 'u1' }]);
    const tenancies = [
      makeTenancy({
        id: 't1',
        unitId: 'u1',
        start: '2023-01-01',
        persons: [
          { from: '2023-01-01', persons: 1 },
          { from: '2024-04-01', persons: 2 },
          { from: '2025-02-01', persons: 3 },
        ],
      }),
    ];
    const segments = buildOccupancy(property, tenancies, year(2024));
    expect(segments.map((s) => [s.start, s.end, s.persons])).toEqual([
      ['2024-01-01', '2024-03-31', 1],
      ['2024-04-01', '2024-12-31', 2],
    ]);
  });

  it('a tenancy that ends before or starts after the period is ignored', () => {
    const property = makeProperty([{ id: 'u1' }]);
    const tenancies = [
      makeTenancy({ id: 'before', unitId: 'u1', start: '2020-01-01', end: '2023-12-31' }),
      makeTenancy({ id: 'after', unitId: 'u1', start: '2025-01-01' }),
    ];
    const segments = buildOccupancy(property, tenancies, year(2024));
    expect(segments).toHaveLength(1);
    expect(segments[0]?.party).toEqual({ kind: 'landlord' });
  });

  it('a tenancy starting on the last day of the period yields a 1-day segment', () => {
    const property = makeProperty([{ id: 'u1' }]);
    const tenancies = [makeTenancy({ id: 't1', unitId: 'u1', start: '2024-12-31' })];
    const segments = buildOccupancy(property, tenancies, year(2024));
    expect(segments.map((s) => [s.party.kind, s.days])).toEqual([
      ['landlord', 365],
      ['tenancy', 1],
    ]);
  });

  it('works for a non-calendar billing period', () => {
    const property = makeProperty([{ id: 'u1' }]);
    const period = interval(d('2024-07-01'), d('2025-06-30'));
    const tenancies = [makeTenancy({ id: 't1', unitId: 'u1', start: '2024-10-15' })];
    const segments = buildOccupancy(property, tenancies, period);
    expect(segments.map((s) => [s.start, s.end])).toEqual([
      ['2024-07-01', '2024-10-14'],
      ['2024-10-15', '2025-06-30'],
    ]);
  });
});

describe('occupancy problems', () => {
  it('reports overlapping tenancies in the same unit and throws', () => {
    const property = makeProperty([{ id: 'u1' }]);
    const tenancies = [
      makeTenancy({ id: 'a', unitId: 'u1', start: '2024-01-01', end: '2024-06-30' }),
      makeTenancy({ id: 'b', unitId: 'u1', start: '2024-06-15' }),
    ];
    expect(findOccupancyProblems(property, tenancies, year(2024))).toEqual([
      {
        kind: 'overlappingTenancies',
        unitId: 'u1',
        tenancyIds: ['a', 'b'],
        from: '2024-06-15',
        to: '2024-06-30',
      },
    ]);
    expect(() => buildOccupancy(property, tenancies, year(2024))).toThrow(OccupancyError);
  });

  it('overlap outside the billing period is not a problem for this period', () => {
    const property = makeProperty([{ id: 'u1' }]);
    const tenancies = [
      makeTenancy({ id: 'a', unitId: 'u1', start: '2022-01-01', end: '2023-06-30' }),
      makeTenancy({ id: 'b', unitId: 'u1', start: '2023-06-01' }),
    ];
    expect(findOccupancyProblems(property, tenancies, year(2024))).toEqual([]);
  });

  it('reports tenancies for unknown units', () => {
    const property = makeProperty([{ id: 'u1' }]);
    const tenancies = [makeTenancy({ id: 'x', unitId: 'ghost', start: '2024-01-01' })];
    expect(findOccupancyProblems(property, tenancies, year(2024))).toEqual([
      { kind: 'unknownUnit', tenancyId: 'x', unitId: 'ghost' },
    ]);
  });
});

describe('occupancy properties', () => {
  const period = year(2024);
  const arbScenario = fc
    .tuple(arbUnitTenancies('u1', period), arbUnitTenancies('u2', period))
    .map(([a, b]) => ({
      property: makeProperty([{ id: 'u1' }, { id: 'u2' }]),
      tenancies: [...a, ...b],
    }));

  it('each unit is covered exactly once, contiguously, over the whole period', () => {
    fc.assert(
      fc.property(arbScenario, ({ property, tenancies }) => {
        const segments = buildOccupancy(property, tenancies, period);
        for (const unit of property.units) {
          const own = segments.filter((s) => s.unitId === unit.id);
          expect(own[0]?.start).toBe(period.start);
          expect(own.at(-1)?.end).toBe(period.end);
          own.forEach((s, i) => {
            expect(s.days).toBe(daysInclusive(s));
            if (i > 0) expect(s.start).toBe(addDays(own[i - 1]?.end ?? s.start, 1));
          });
          expect(own.reduce((sum, s) => sum + s.days, 0)).toBe(daysInclusive(period));
        }
      }),
    );
  });

  it('vacancy segments are landlord with 0 persons; tenancy days match the tenancy', () => {
    fc.assert(
      fc.property(arbScenario, ({ property, tenancies }) => {
        const segments = buildOccupancy(property, tenancies, period);
        for (const s of segments) {
          if (s.party.kind === 'landlord') expect(s.persons).toBe(0);
        }
        for (const t of tenancies) {
          const days = segments
            .filter((s) => s.party.kind === 'tenancy' && s.party.tenancyId === t.id)
            .reduce((sum, s) => sum + s.days, 0);
          expect(days).toBe(daysInclusive(interval(t.start, t.end ?? period.end)));
        }
      }),
    );
  });
});
