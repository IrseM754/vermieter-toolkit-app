/**
 * Per-cost-item allocation (T-17): segment weights → per party (tenancy or landlord) → cents.
 *
 * Rounding happens once per cost item: segment weights are summed per party first, then the item
 * amount is split across parties with the largest remainder method. So the parties' shares always
 * add up exactly to the item amount, and each is within one cent of its exact share.
 */
import { allocateByWeights } from './allocation';
import { partyKey, type CostItem, type PartyRef, type Property } from './domain';
import { cents, sumCents, type Cents } from './money';
import type { OccupancySegment } from './occupancy';
import { computeWeights, type SegmentWeight, type WeightProblem } from './weights';

export interface PartyShare {
  readonly party: PartyRef;
  readonly amount: Cents;
  /** Sum of this party's segment weights (0 for fixedAmounts). */
  readonly weight: bigint;
  /** Segment-level detail for the "Rechenweg"; empty for fixedAmounts. */
  readonly components: readonly SegmentWeight[];
}

export type CostAllocationProblem =
  | WeightProblem
  | { readonly kind: 'fixedAmountsMismatch'; readonly expected: Cents; readonly actual: Cents }
  | { readonly kind: 'fixedAmountsUnknownTenancy'; readonly tenancyId: string };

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
    item.amount,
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
