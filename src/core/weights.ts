/**
 * Weight calculation per distribution key (T-16). Every weight is "quantity of the unit × days" for
 * one occupancy segment, as an exact bigint:
 *   area        → Wohnfläche (1/100 m²) × days              (LR-06 default key)
 *   persons     → persons × days (person-days; vacancy = 0)  (LR-11)
 *   units       → 1 × days
 *   mea         → MEA × days
 *   consumption → recorded consumption of the unit × days   (LR-06 second sentence)
 *   direct      → days if the segment is in the chosen unit, else 0
 *   customRatio → agreed ratio of the unit × days
 * Because every unit's segments cover the whole billing period, multiplying a per-unit quantity by
 * days splits it between the unit's occupants by time, and vacancy days fall to the landlord (LR-11).
 *
 * `fixedAmounts` has no weights (amounts come from the provider) and is handled in costAllocation.
 */
import type { DistributionKey, Property, Unit } from './domain';
import type { OccupancySegment } from './occupancy';

export type WeightedKey = Exclude<
  DistributionKey,
  { type: 'fixedAmounts' | 'heatingSplit' | 'consumptionByParty' }
>;

export type WeightProblem =
  | { readonly kind: 'missingMea'; readonly unitId: string }
  | {
      readonly kind: 'missingUnitValue';
      readonly keyType: 'consumption' | 'customRatio';
      readonly unitId: string;
    }
  | { readonly kind: 'unknownUnitInKey'; readonly unitId: string }
  | { readonly kind: 'allWeightsZero'; readonly keyType: DistributionKey['type'] };

export interface SegmentWeight {
  readonly segment: OccupancySegment;
  /** The per-unit quantity used (area, persons, MEA, consumption, ratio, 1 or 0/1 for direct). */
  readonly quantity: bigint;
  /** quantity × days */
  readonly weight: bigint;
}

export type WeightsResult =
  | { readonly ok: true; readonly weights: readonly SegmentWeight[]; readonly total: bigint }
  | { readonly ok: false; readonly problems: readonly WeightProblem[] };

function quantityFor(
  key: WeightedKey,
  unit: Unit,
  segment: OccupancySegment,
): bigint | WeightProblem {
  switch (key.type) {
    case 'area':
      return BigInt(unit.areaCentiM2);
    case 'persons':
      return BigInt(segment.persons);
    case 'units':
      return 1n;
    case 'mea':
      return unit.mea === undefined ? { kind: 'missingMea', unitId: unit.id } : BigInt(unit.mea);
    case 'consumption':
    case 'customRatio': {
      const value = key.byUnit[unit.id];
      return value === undefined
        ? { kind: 'missingUnitValue', keyType: key.type, unitId: unit.id }
        : BigInt(value);
    }
    case 'direct':
      return unit.id === key.unitId ? 1n : 0n;
  }
}

/** Unit ids referenced by a key that do not exist in the property. */
function unknownUnits(key: WeightedKey, property: Property): string[] {
  const ids = new Set(property.units.map((u) => u.id));
  if (key.type === 'direct') return ids.has(key.unitId) ? [] : [key.unitId];
  if (key.type === 'consumption' || key.type === 'customRatio') {
    return Object.keys(key.byUnit).filter((id) => !ids.has(id));
  }
  return [];
}

export function computeWeights(
  key: WeightedKey,
  property: Property,
  segments: readonly OccupancySegment[],
): WeightsResult {
  const problems: WeightProblem[] = unknownUnits(key, property).map((unitId) => ({
    kind: 'unknownUnitInKey' as const,
    unitId,
  }));

  const unitsById = new Map(property.units.map((u) => [u.id, u]));
  const reported = new Set<string>();
  const weights: SegmentWeight[] = [];
  let total = 0n;

  for (const segment of segments) {
    const unit = unitsById.get(segment.unitId);
    if (!unit) continue; // occupancy is built from the same property; cannot happen
    const quantity = quantityFor(key, unit, segment);
    if (typeof quantity !== 'bigint') {
      const id = JSON.stringify(quantity);
      if (!reported.has(id)) problems.push(quantity);
      reported.add(id);
      continue;
    }
    const weight = quantity * BigInt(segment.days);
    weights.push({ segment, quantity, weight });
    total += weight;
  }

  if (problems.length === 0 && total === 0n)
    problems.push({ kind: 'allWeightsZero', keyType: key.type });
  return problems.length > 0 ? { ok: false, problems } : { ok: true, weights, total };
}
