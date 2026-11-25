/**
 * Occupancy timeline (T-15): for a billing period, split every unit's days into segments, each with
 * one party (a tenancy or the landlord for vacancy) and a constant person count.
 *
 * Invariant: for every unit, the segments are contiguous, non-overlapping and cover exactly the whole
 * billing period. Vacancy segments belong to the landlord and count 0 persons (LR-11).
 */
import {
  addDays,
  daysInclusive,
  interval,
  maxDate,
  minDate,
  overlap,
  type DateInterval,
  type IsoDate,
} from './dates';
import { LANDLORD, type PartyRef, type Property, type Tenancy } from './domain';

export interface OccupancySegment {
  readonly unitId: string;
  readonly start: IsoDate;
  readonly end: IsoDate;
  readonly days: number;
  readonly party: PartyRef;
  /** Persons living in the unit during this segment; 0 for vacancy. */
  readonly persons: number;
}

export type OccupancyProblem =
  | { readonly kind: 'unknownUnit'; readonly tenancyId: string; readonly unitId: string }
  | {
      readonly kind: 'overlappingTenancies';
      readonly unitId: string;
      readonly tenancyIds: readonly [string, string];
      readonly from: IsoDate;
      readonly to: IsoDate;
    };

export class OccupancyError extends Error {
  override name = 'OccupancyError';
  constructor(readonly problems: readonly OccupancyProblem[]) {
    super(`Occupancy cannot be built: ${problems.map((p) => p.kind).join(', ')}`);
  }
}

function tenancyInterval(tenancy: Tenancy, period: DateInterval): DateInterval | null {
  const end = tenancy.end ?? period.end;
  if (end < tenancy.start) return null;
  return overlap(interval(tenancy.start, end), period);
}

/** Structural problems that make an occupancy timeline impossible. */
export function findOccupancyProblems(
  property: Property,
  tenancies: readonly Tenancy[],
  period: DateInterval,
): OccupancyProblem[] {
  const problems: OccupancyProblem[] = [];
  const unitIds = new Set(property.units.map((u) => u.id));
  for (const t of tenancies) {
    if (!unitIds.has(t.unitId))
      problems.push({ kind: 'unknownUnit', tenancyId: t.id, unitId: t.unitId });
  }
  for (const unit of property.units) {
    const inUnit = tenancies.filter((t) => t.unitId === unit.id);
    for (let i = 0; i < inUnit.length; i++) {
      for (let j = i + 1; j < inUnit.length; j++) {
        const a = inUnit[i];
        const b = inUnit[j];
        if (!a || !b) continue;
        const ia = tenancyInterval(a, period);
        const ib = tenancyInterval(b, period);
        const common = ia && ib ? overlap(ia, ib) : null;
        if (common) {
          problems.push({
            kind: 'overlappingTenancies',
            unitId: unit.id,
            tenancyIds: [a.id, b.id],
            from: common.start,
            to: common.end,
          });
        }
      }
    }
  }
  return problems;
}

/** Split one tenancy's clipped interval at its person-count changes. */
function tenancySegments(
  unitId: string,
  tenancy: Tenancy,
  range: DateInterval,
): OccupancySegment[] {
  const segments: OccupancySegment[] = [];
  // Own use occupies the unit (with persons) but the landlord bears the shares.
  const party: PartyRef =
    tenancy.ownUse === true ? LANDLORD : { kind: 'tenancy', tenancyId: tenancy.id };
  tenancy.personCounts.forEach((entry, index) => {
    const next = tenancy.personCounts[index + 1];
    const entryEnd = next ? addDays(next.from, -1) : range.end;
    const start = maxDate(entry.from, range.start);
    const end = minDate(entryEnd, range.end);
    if (start > end) return;
    segments.push({
      unitId,
      start,
      end,
      days: daysInclusive({ start, end }),
      party,
      persons: entry.persons,
    });
  });
  return segments;
}

function vacancySegment(unitId: string, start: IsoDate, end: IsoDate): OccupancySegment {
  return { unitId, start, end, days: daysInclusive({ start, end }), party: LANDLORD, persons: 0 };
}

/**
 * Build the occupancy timeline. Throws OccupancyError if findOccupancyProblems reports anything.
 * Segments are ordered by unit (property order) and then by date.
 */
export function buildOccupancy(
  property: Property,
  tenancies: readonly Tenancy[],
  period: DateInterval,
): OccupancySegment[] {
  const problems = findOccupancyProblems(property, tenancies, period);
  if (problems.length > 0) throw new OccupancyError(problems);

  const result: OccupancySegment[] = [];
  for (const unit of property.units) {
    const clipped = tenancies
      .filter((t) => t.unitId === unit.id)
      .map((t) => ({ tenancy: t, range: tenancyInterval(t, period) }))
      .filter((x): x is { tenancy: Tenancy; range: DateInterval } => x.range !== null)
      .sort((a, b) => (a.range.start < b.range.start ? -1 : 1));

    let cursor: IsoDate = period.start;
    for (const { tenancy, range } of clipped) {
      if (cursor < range.start)
        result.push(vacancySegment(unit.id, cursor, addDays(range.start, -1)));
      result.push(...tenancySegments(unit.id, tenancy, range));
      cursor = addDays(range.end, 1);
    }
    if (cursor <= period.end) result.push(vacancySegment(unit.id, cursor, period.end));
  }
  return result;
}
