/**
 * Statement result per tenancy (T-19): lines per cost item, total share, advances, Nachzahlung /
 * Guthaben, and the data needed to explain each line ("Rechenweg").
 *
 * Invariant (tested): for every included cost item, the tenants' shares plus the landlord's share add
 * up exactly to the item amount. Excluded items (non-allocatable, or not agreed in the lease) are
 * borne entirely by the landlord and never appear on a tenant's statement.
 */
import { tenancyRangeInPeriod, summarizeAdvances, type AdvanceSummary } from './advances';
import { allocateByWeights } from './allocation';
import {
  allocateCostItem,
  type CostAllocationProblem,
  type PartyShare,
  type SplitPart,
} from './costAllocation';
import { daysInclusive, type DateInterval } from './dates';
import {
  isNonAllocatableCategory,
  partyKey,
  type CostItem,
  type DistributionKeyType,
  type PartyRef,
  type StatementInput,
  type Tenancy,
} from './domain';
import { unverifiedRules, type RuleId } from './legal/constants';
import { addCents, cents, subtractCents, sumCents, ZERO_CENTS, type Cents } from './money';
import {
  buildOccupancy,
  findOccupancyProblems,
  type OccupancyProblem,
  type OccupancySegment,
} from './occupancy';
import type { SegmentWeight } from './weights';

export type ExclusionReason = 'nonAllocatable' | 'notAgreedInLease';

export interface StatementLine {
  readonly costItemId: string;
  readonly label: string;
  readonly category: CostItem['category'];
  readonly keyType: DistributionKeyType;
  /** Total cost of the item for the building (LR-04 a). */
  readonly itemTotal: Cents;
  /** Sum of all weights of the item (0 for fixedAmounts). */
  readonly totalWeight: bigint;
  /** This tenancy's weight (0 for fixedAmounts). */
  readonly tenancyWeight: bigint;
  /** This tenancy's share (LR-04 c). */
  readonly share: Cents;
  /** Segment detail for "Rechenweg anzeigen". */
  readonly components: readonly SegmentWeight[];
  /** Only for heatingSplit: consumption part and area part (T-54.2). */
  readonly parts?: readonly SplitPart[];
}

export interface HouseholdServiceLine {
  readonly costItemId: string;
  readonly label: string;
  /** Tenant's share of the labour/travel costs (LR-09). Not a tax amount. */
  readonly amount: Cents;
  /**
   * True when the item has no weights (provider amounts, key fixedAmounts): the labour costs are
   * then split in proportion to each party's amount, which the document must say (T-54.15).
   */
  readonly splitByAmount: boolean;
}

/** A share the landlord bears because the lease does not pass this category on (T-22.4). */
export interface ExcludedByLeaseLine {
  readonly costItemId: string;
  readonly label: string;
  readonly category: CostItem['category'];
  /** The share this tenancy would have had; borne by the landlord instead. */
  readonly share: Cents;
}

export type Outcome = 'nachzahlung' | 'guthaben' | 'ausgeglichen';

export interface TenancyStatement {
  readonly tenancy: Tenancy;
  readonly range: DateInterval;
  readonly daysInPeriod: number;
  readonly lines: readonly StatementLine[];
  readonly totalShare: Cents;
  readonly advances: AdvanceSummary;
  /** totalShare − credited advances: positive = Nachzahlung, negative = Guthaben (LR-04 d). */
  readonly balance: Cents;
  readonly outcome: Outcome;
  readonly householdServices: readonly HouseholdServiceLine[];
  /** Items whose category the lease does not pass on to this tenancy (landlord bears them). */
  readonly excludedByLease: readonly ExcludedByLeaseLine[];
}

export interface ItemSummary {
  readonly item: CostItem;
  readonly included: boolean;
  readonly exclusionReason?: ExclusionReason;
  /** Landlord share of an included item (vacancy etc.); the whole amount if excluded. */
  readonly landlordShare: Cents;
}

export type StatementProblem =
  | { readonly kind: 'occupancy'; readonly problem: OccupancyProblem }
  | {
      readonly kind: 'costItem';
      readonly costItemId: string;
      readonly problem: CostAllocationProblem;
    };

export type StatementResult =
  | {
      readonly ok: true;
      readonly period: DateInterval;
      readonly segments: readonly OccupancySegment[];
      readonly tenancies: readonly TenancyStatement[];
      readonly items: readonly ItemSummary[];
      readonly landlordTotal: Cents;
      readonly rulesUsed: readonly RuleId[];
      readonly unverifiedRules: readonly RuleId[];
    }
  | { readonly ok: false; readonly problems: readonly StatementProblem[] };

export function exclusionReason(item: CostItem): ExclusionReason | undefined {
  if (isNonAllocatableCategory(item.category)) return 'nonAllocatable';
  if (!item.agreedInLease) return 'notAgreedInLease';
  return undefined;
}

function outcomeOf(balance: Cents): Outcome {
  if (balance > 0) return 'nachzahlung';
  if (balance < 0) return 'guthaben';
  return 'ausgeglichen';
}

/** LR-09: split an item's labour costs in the same proportions as the item itself. */
function householdServiceShares(
  item: CostItem,
  shares: readonly PartyShare[],
): { byParty: Map<string, Cents>; splitByAmount: boolean } {
  const byParty = new Map<string, Cents>();
  const useWeights = shares.some((s) => s.weight > 0n);
  const result = { byParty, splitByAmount: !useWeights };
  const labour = item.householdServicesLabour;
  if (labour === undefined || labour === 0) return result;
  const raw = shares.map((s) => (useWeights ? s.weight : BigInt(Math.abs(s.amount))));
  if (raw.every((w) => w === 0n)) return result;
  const parts = allocateByWeights(labour, raw);
  shares.forEach((s, i) => byParty.set(partyKey(s.party), parts[i] ?? ZERO_CENTS));
  return result;
}

function collectRules(
  input: StatementInput,
  segments: readonly OccupancySegment[],
  items: readonly ItemSummary[],
): RuleId[] {
  // LR-13: the tenant's objection period is shown with every result (T-22.18).
  const rules = new Set<RuleId>(['LR-01', 'LR-02', 'LR-03', 'LR-04', 'LR-13', 'LR-14', 'LR-15']);
  if (segments.some((s) => s.party.kind === 'landlord')) rules.add('LR-11');
  // LR-12 only when a unit really changes tenant: at least two different tenancies in the period.
  // A vacancy gap or own use alone is LR-11, not a tenant change.
  for (const unit of input.property.units) {
    const tenancyIds = new Set(
      segments
        .filter((s) => s.unitId === unit.id && s.party.kind === 'tenancy')
        .map((s) => partyKey(s.party)),
    );
    if (tenancyIds.size > 1) rules.add('LR-12');
  }
  for (const summary of items) {
    if (summary.exclusionReason === 'nonAllocatable') rules.add('LR-05');
    if (!summary.included) continue;
    const { key, category, householdServicesLabour } = summary.item;
    // LR-06 (§ 556a Abs. 1 BGB) covers both the area default and consumption-based keys.
    if (
      key.type === 'area' ||
      key.type === 'consumption' ||
      key.type === 'heatingSplit' ||
      key.type === 'consumptionByParty'
    )
      rules.add('LR-06');
    if (key.type === 'consumptionByParty') rules.add('LR-12');
    if (key.type === 'persons') rules.add('LR-11');
    if (['heizung', 'warmwasser', 'heizung_warmwasser_verbunden'].includes(category))
      rules.add('LR-07');
    if (householdServicesLabour !== undefined && householdServicesLabour > 0) rules.add('LR-09');
  }
  return [...rules].sort();
}

export class StatementInvariantError extends Error {
  override name = 'StatementInvariantError';
}

/**
 * Last line of defence: every cent of every cost item must end up on exactly one statement or with
 * the landlord. A violation is a programming error (or unvalidated input such as duplicate ids), so
 * it throws instead of producing a document with wrong numbers.
 */
function assertMoneyConserved(
  costItems: readonly CostItem[],
  statements: readonly TenancyStatement[],
  landlordTotal: Cents,
): void {
  const costs = sumCents(costItems.map((c) => c.amount));
  const distributed = sumCents([...statements.map((s) => s.totalShare), landlordTotal]);
  if (costs !== distributed) {
    throw new StatementInvariantError(
      `Money not conserved: costs ${String(costs)} cents, distributed ${String(distributed)} cents`,
    );
  }
}

export function computeStatement(input: StatementInput): StatementResult {
  const { property, period, tenancies, costItems } = input;

  const occupancyProblems = findOccupancyProblems(property, tenancies, period);
  if (occupancyProblems.length > 0) {
    return {
      ok: false,
      problems: occupancyProblems.map((problem) => ({ kind: 'occupancy', problem })),
    };
  }
  const segments = buildOccupancy(property, tenancies, period);
  // Only tenancies with days in this period may receive amounts; anything else would be lost money.
  const tenancyIds = new Set(
    tenancies
      .filter((t) => t.ownUse !== true && tenancyRangeInPeriod(t, period) !== null)
      .map((t) => t.id),
  );

  const problems: StatementProblem[] = [];
  const linesByParty = new Map<string, StatementLine[]>();
  const labourByParty = new Map<string, HouseholdServiceLine[]>();
  const items: ItemSummary[] = [];
  const excludedByParty = new Map<string, ExcludedByLeaseLine[]>();
  const tenancyById = new Map(tenancies.map((t) => [t.id, t]));

  for (const item of costItems) {
    const reason = exclusionReason(item);
    if (reason) {
      items.push({ item, included: false, exclusionReason: reason, landlordShare: item.amount });
      continue;
    }
    const allocation = allocateCostItem(item, property, segments, tenancyIds);
    if (!allocation.ok) {
      for (const problem of allocation.problems)
        problems.push({ kind: 'costItem', costItemId: item.id, problem });
      continue;
    }
    const labour = householdServiceShares(item, allocation.shares);
    let landlordShare = ZERO_CENTS;
    for (const share of allocation.shares) {
      const key = partyKey(share.party);
      if (share.party.kind === 'landlord') {
        landlordShare = addCents(landlordShare, share.amount);
        continue;
      }
      const agreed = tenancyById.get(share.party.tenancyId)?.agreedCategories;
      if (agreed !== undefined && !agreed.includes(item.category)) {
        // Not passed on by this lease: the landlord bears it; the other tenants are unaffected.
        landlordShare = addCents(landlordShare, share.amount);
        const excluded = excludedByParty.get(key) ?? [];
        excluded.push({
          costItemId: item.id,
          label: item.label,
          category: item.category,
          share: share.amount,
        });
        excludedByParty.set(key, excluded);
        continue;
      }
      const lines = linesByParty.get(key) ?? [];
      lines.push({
        costItemId: item.id,
        label: item.label,
        category: item.category,
        keyType: item.key.type,
        itemTotal: item.amount,
        totalWeight: allocation.totalWeight,
        tenancyWeight: share.weight,
        share: share.amount,
        components: share.components,
        ...(share.parts ? { parts: share.parts } : {}),
      });
      linesByParty.set(key, lines);
      const labourShare = labour.byParty.get(key);
      if (labourShare !== undefined) {
        const list = labourByParty.get(key) ?? [];
        list.push({
          costItemId: item.id,
          label: item.label,
          amount: labourShare,
          splitByAmount: labour.splitByAmount,
        });
        labourByParty.set(key, list);
      }
    }
    items.push({ item, included: true, landlordShare });
  }

  if (problems.length > 0) return { ok: false, problems };

  const statements: TenancyStatement[] = [];
  for (const tenancy of tenancies) {
    const range = tenancyRangeInPeriod(tenancy, period);
    if (!range) continue; // tenancy does not touch this billing period
    if (tenancy.ownUse === true) continue; // Eigennutzung: landlord bears it, no statement
    const party: PartyRef = { kind: 'tenancy', tenancyId: tenancy.id };
    const lines = linesByParty.get(partyKey(party)) ?? [];
    const totalShare = sumCents(lines.map((l) => l.share));
    const advances = summarizeAdvances(tenancy, period, input.advancesReceived?.[tenancy.id]);
    const balance = subtractCents(totalShare, advances.credited);
    statements.push({
      tenancy,
      range,
      daysInPeriod: daysInclusive(range),
      lines,
      totalShare,
      advances,
      balance,
      outcome: outcomeOf(balance),
      householdServices: labourByParty.get(partyKey(party)) ?? [],
      excludedByLease: excludedByParty.get(partyKey(party)) ?? [],
    });
  }

  const landlordTotal = cents(sumCents(items.map((i) => i.landlordShare)));
  assertMoneyConserved(costItems, statements, landlordTotal);

  const rulesUsed = collectRules(input, segments, items);
  return {
    ok: true,
    period,
    segments,
    tenancies: statements,
    items,
    landlordTotal,
    rulesUsed,
    unverifiedRules: unverifiedRules(rulesUsed),
  };
}
