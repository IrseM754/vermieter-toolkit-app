/**
 * Per-cost-item allocation (T-17): segment weights → per party (tenancy or landlord) → cents.
 *
 * Rounding happens once per cost item: segment weights are summed per party first, then the item
 * amount is split across parties with the largest remainder method. So the parties' shares always
 * add up exactly to the item amount, and each is within one cent of its exact share.
 * Exception: the manual heating split rounds twice (first the two parts, then each part), so a
 * share there is within two cents of its exact share (T-54.18, property-tested).
 */
import { allocateByWeights } from './allocation';
import { partyKey, type CostItem, type PartyRef, type Property } from './domain';
import { cents, sumCents, type Cents } from './money';
import type { OccupancySegment } from './occupancy';
import {
  computeWeights,
  type SegmentWeight,
  type WeightedKey,
  type WeightProblem,
} from './weights';

/**
 * One part of a manual heating split (LR-07, T-54.2): the consumption part or the area part, with
 * the weights used for it, so the Rechenweg can show both calculations.
 */
export interface SplitPart {
  /** consumption: per unit × days (heatingSplit); reading: per party, no days (T-44b). */
  readonly basis: 'consumption' | 'reading' | 'area';
  /** Amount of this part for the whole building. */
  readonly partTotal: Cents;
  readonly totalWeight: bigint;
  /** This party's weight in this part. */
  readonly weight: bigint;
  /** This party's amount from this part. */
  readonly amount: Cents;
}

export interface PartyShare {
  readonly party: PartyRef;
  readonly amount: Cents;
  /** Sum of this party's segment weights (0 for fixedAmounts). */
  readonly weight: bigint;
  /** Segment-level detail for the "Rechenweg"; empty for fixedAmounts. */
  readonly components: readonly SegmentWeight[];
  /** Only for two-part heating splits: consumption part and area part. */
  readonly parts?: readonly SplitPart[];
}

export type CostAllocationProblem =
  | WeightProblem
  | { readonly kind: 'fixedAmountsMismatch'; readonly expected: Cents; readonly actual: Cents }
  | { readonly kind: 'fixedAmountsUnknownTenancy'; readonly tenancyId: string }
  | { readonly kind: 'readingUnknownTenancy'; readonly tenancyId: string }
  | { readonly kind: 'readingMissing'; readonly tenancyId: string };

export type CostAllocationResult =
  | {
      readonly ok: true;
      readonly item: CostItem;
      /** Sum of all parties' weights (0 for fixedAmounts). */
      readonly totalWeight: bigint;
      readonly shares: readonly PartyShare[];
    }
  | {
      readonly ok: false;
      readonly item: CostItem;
      readonly problems: readonly CostAllocationProblem[];
    };

function allocateFixedAmounts(
  item: CostItem,
  amounts: readonly { party: PartyRef; amount: Cents }[],
  knownTenancyIds: ReadonlySet<string>,
): CostAllocationResult {
  const problems: CostAllocationProblem[] = [];
  const byParty = new Map<string, { party: PartyRef; amount: number }>();
  for (const entry of amounts) {
    if (entry.party.kind === 'tenancy' && !knownTenancyIds.has(entry.party.tenancyId)) {
      problems.push({ kind: 'fixedAmountsUnknownTenancy', tenancyId: entry.party.tenancyId });
    }
    const key = partyKey(entry.party);
    const existing = byParty.get(key);
    byParty.set(key, { party: entry.party, amount: (existing?.amount ?? 0) + entry.amount });
  }
  const actual = sumCents(amounts.map((a) => a.amount));
  if (actual !== item.amount)
    problems.push({ kind: 'fixedAmountsMismatch', expected: item.amount, actual });
  if (problems.length > 0) return { ok: false, item, problems };

  return {
    ok: true,
    item,
    totalWeight: 0n,
    shares: [...byParty.values()].map(({ party, amount }) => ({
      party,
      amount: cents(amount),
      weight: 0n,
      components: [],
    })),
  };
}

/**
 * Allocate one cost item. `segments` must come from buildOccupancy for the same property and period.
 * `tenancyIds` are the tenancies of the statement (used to check fixedAmounts references).
 */
export function allocateCostItem(
  item: CostItem,
  property: Property,
  segments: readonly OccupancySegment[],
  tenancyIds: ReadonlySet<string>,
): CostAllocationResult {
  const key = item.key;
  if (key.type === 'fixedAmounts') return allocateFixedAmounts(item, key.amounts, tenancyIds);
  if (key.type === 'heatingSplit') {
    return allocateTwoParts(
      item,
      key.consumptionPercent,
      'consumption',
      property,
      segments,
      (part) =>
        allocateWeighted(
          item,
          part,
          { type: 'consumption', byUnit: key.byUnit },
          property,
          segments,
        ),
    );
  }
  if (key.type === 'consumptionByParty') {
    const percent = key.consumptionPercent;
    if (percent === undefined) {
      return allocateByReadings(item, item.amount, key.readings, tenancyIds);
    }
    return allocateTwoParts(item, percent, 'reading', property, segments, (part) =>
      allocateByReadings(item, part, key.readings, tenancyIds),
    );
  }
  return allocateWeighted(item, item.amount, key, property, segments);
}

/**
 * LR-07 manual heating entry: split the amount into a consumption part and an area part
 * (largest remainder over [p, 100 − p]), allocate each part with its own weights, then add the
 * parties' shares. Each part sums exactly, so the item does too. The consumption part is per unit
 * × days (heatingSplit) or per party reading (consumptionByParty with a percentage, T-44b).
 */
function allocateTwoParts(
  item: CostItem,
  consumptionPercent: number,
  consumptionBasis: 'consumption' | 'reading',
  property: Property,
  segments: readonly OccupancySegment[],
  allocateConsumption: (part: Cents) => CostAllocationResult,
): CostAllocationResult {
  const [consumptionPart = cents(0), areaPart = cents(0)] = allocateByWeights(item.amount, [
    BigInt(consumptionPercent),
    BigInt(100 - consumptionPercent),
  ]);
  const parts = [
    allocateConsumption(consumptionPart),
    allocateWeighted(item, areaPart, { type: 'area' }, property, segments),
  ];
  const problems = parts.flatMap((p) => (p.ok ? [] : p.problems));
  if (problems.length > 0) return { ok: false, item, problems };

  const bases = [consumptionBasis, 'area'] as const;
  const partTotals = [consumptionPart, areaPart];
  const merged = new Map<
    string,
    { party: PartyRef; amount: number; components: SegmentWeight[]; parts: SplitPart[] }
  >();
  parts.forEach((part, index) => {
    if (!part.ok) return;
    for (const share of part.shares) {
      const k = partyKey(share.party);
      const entry = merged.get(k) ?? { party: share.party, amount: 0, components: [], parts: [] };
      entry.amount += share.amount;
      entry.components.push(...share.components);
      entry.parts.push({
        basis: bases[index] ?? 'area',
        partTotal: partTotals[index] ?? cents(0),
        totalWeight: part.totalWeight,
        weight: share.weight,
        amount: share.amount,
      });
      merged.set(k, entry);
    }
  });
  return {
    ok: true,
    item,
    totalWeight: 0n, // two different weight bases; see components for the Rechenweg
    shares: [...merged.values()].map((m) => ({
      party: m.party,
      amount: cents(m.amount),
      weight: 0n,
      components: m.components,
      parts: m.parts,
    })),
  };
}

/**
 * T-22.13a: consumption recorded per party (interim reading on tenant change, § 9b HeizkostenV).
 * The reading is the weight; it is not multiplied by days. Every tenancy of the statement needs a
 * reading (otherwise it would silently pay nothing); the landlord's reading (vacancy) is optional.
 */
function allocateByReadings(
  item: CostItem,
  amount: Cents,
  readings: readonly { party: PartyRef; value: number }[],
  tenancyIds: ReadonlySet<string>,
): CostAllocationResult {
  const problems: CostAllocationProblem[] = [];
  const read = new Set<string>();
  for (const r of readings) {
    if (r.party.kind !== 'tenancy') continue;
    read.add(r.party.tenancyId);
    if (!tenancyIds.has(r.party.tenancyId))
      problems.push({ kind: 'readingUnknownTenancy', tenancyId: r.party.tenancyId });
  }
  for (const id of tenancyIds)
    if (!read.has(id)) problems.push({ kind: 'readingMissing', tenancyId: id });
  const weights = readings.map((r) => BigInt(r.value));
  const totalWeight = weights.reduce((a, b) => a + b, 0n);
  if (problems.length === 0 && totalWeight === 0n)
    problems.push({ kind: 'allWeightsZero', keyType: 'consumptionByParty' });
  if (problems.length > 0) return { ok: false, item, problems };

  const amounts = allocateByWeights(amount, weights);
  return {
    ok: true,
    item,
    totalWeight,
    shares: readings.map((r, i) => ({
      party: r.party,
      amount: amounts[i] ?? cents(0),
      weight: weights[i] ?? 0n,
      components: [],
    })),
  };
}

function allocateWeighted(
  item: CostItem,
  amount: Cents,
  key: WeightedKey,
  property: Property,
  segments: readonly OccupancySegment[],
): CostAllocationResult {
  const weights = computeWeights(key, property, segments);
  if (!weights.ok) return { ok: false, item, problems: weights.problems };

  // Group by party, in order of first appearance (deterministic: property unit order, then date).
  const groups = new Map<
    string,
    { party: PartyRef; weight: bigint; components: SegmentWeight[] }
  >();
  for (const w of weights.weights) {
    const k = partyKey(w.segment.party);
    const group = groups.get(k) ?? { party: w.segment.party, weight: 0n, components: [] };
    group.weight += w.weight;
    group.components.push(w);
    groups.set(k, group);
  }
  const list = [...groups.values()];
  const amounts = allocateByWeights(
    amount,
    list.map((g) => g.weight),
  );

  return {
    ok: true,
    item,
    totalWeight: weights.total,
    shares: list.map((g, i) => ({
      party: g.party,
      amount: amounts[i] ?? cents(0),
      weight: g.weight,
      components: g.components,
    })),
  };
}
