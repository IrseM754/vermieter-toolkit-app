/**
 * Deliberately naive REFERENCE implementation of the statement calculation (CLAUDE.md §5).
 *
 * Rules:
 * - Shares NO code with src/core (no imports from it, not even types).
 * - Uses a different algorithm: it walks the billing period day by day using JavaScript's UTC
 *   calendar, accumulates "quantity-days" per party, then rounds with its own largest-remainder code.
 * - Works directly on the raw JSON of a golden case.
 * Clarity over speed. If core and reference disagree, one of them is wrong — investigate both.
 */

// ---------- raw input shapes (copied by hand, not imported) ----------

export interface RefUnit {
  id: string;
  areaCentiM2: number;
  mea?: number;
}
export interface RefTenancy {
  id: string;
  unitId: string;
  start: string;
  end: string | null;
  personCounts: { from: string; persons: number }[];
  ownUse?: boolean;
  agreedCategories?: string[];
  advancePayments: { from: string; monthly: number }[];
}
export type RefParty = { kind: 'tenancy'; tenancyId: string } | { kind: 'landlord' };
export type RefKey =
  | { type: 'area' | 'persons' | 'units' | 'mea' }
  | { type: 'consumption' | 'customRatio'; byUnit: Record<string, number> }
  | { type: 'direct'; unitId: string }
  | { type: 'heatingSplit'; consumptionPercent: number; byUnit: Record<string, number> }
  | { type: 'fixedAmounts'; amounts: { party: RefParty; amount: number }[] }
  | {
      type: 'consumptionByParty';
      readings: { party: RefParty; value: number }[];
      consumptionPercent?: number;
    };
export interface RefCostItem {
  id: string;
  category: string;
  amount: number;
  key: RefKey;
  agreedInLease: boolean;
  householdServicesLabour?: number;
}
export interface RefInput {
  property: { units: RefUnit[] };
  period: { start: string; end: string };
  tenancies: RefTenancy[];
  costItems: RefCostItem[];
  advancesReceived?: Record<string, number>;
}

export interface RefTenancyResult {
  tenancyId: string;
  lines: Record<string, number>;
  totalShare: number;
  advances: number;
  balance: number;
  /** LR-09 labour share per cost item; only present when some item has a labour part. */
  householdServices?: Record<string, number>;
}
export interface RefResult {
  tenancies: RefTenancyResult[];
  landlordTotal: number;
}

// ---------- naive calendar ----------

const DAY_MS = 86_400_000;

function toUtcMs(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number];
  return Date.UTC(y, m - 1, d);
}

function toIso(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/** Every calendar day from start to end inclusive, as ISO strings. */
function eachDay(start: string, end: string): string[] {
  const days: string[] = [];
  for (let ms = toUtcMs(start); ms <= toUtcMs(end); ms += DAY_MS) days.push(toIso(ms));
  return days;
}

function monthLength(iso: string): number {
  const [y, m] = iso.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(y, m, 0)).getUTCDate(); // day 0 of next month = last day of this month
}

// ---------- naive helpers ----------

const NON_ALLOCATABLE = new Set(['verwaltung', 'instandhaltung']);

function occupantOn(day: string, unitId: string, tenancies: RefTenancy[]): RefTenancy | undefined {
  return tenancies.find(
    (t) => t.unitId === unitId && t.start <= day && (t.end === null || day <= t.end),
  );
}

/** The entry with the latest `from` that is <= day (entries are a step function over time). */
function valueOn<T extends { from: string }>(entries: T[], day: string): T | undefined {
  let found: T | undefined;
  for (const e of entries)
    if (e.from <= day && (found === undefined || e.from > found.from)) found = e;
  return found;
}

/** True when the tenancy's lease lists categories and this one is not among them. */
function leaseExcludes(input: RefInput, partyName: string, category: string): boolean {
  if (!partyName.startsWith('tenancy:')) return false;
  const t = input.tenancies.find((x) => `tenancy:${x.id}` === partyName);
  return t?.agreedCategories !== undefined && !t.agreedCategories.includes(category);
}

function partyId(t: RefTenancy | undefined): string {
  return t && t.ownUse !== true ? `tenancy:${t.id}` : 'landlord';
}

/**
 * Largest remainder, written independently: compute exact shares total*w/W as (quotient, remainder),
 * hand out floors, then give one cent each to the largest remainders (ties: earlier position first).
 * Negative totals: allocate the absolute value and flip the sign.
 */
function hamilton(total: number, weights: bigint[]): number[] {
  const W = weights.reduce((a, b) => a + b, 0n);
  if (W === 0n) throw new Error('reference: all weights zero');
  const sign = total < 0 ? -1 : 1;
  const T = BigInt(Math.abs(total));
  const rows = weights.map((w, position) => ({ position, floor: (T * w) / W, rest: (T * w) % W }));
  let handedOut = rows.reduce((a, r) => a + r.floor, 0n);
  const byRest = [...rows].sort((a, b) =>
    a.rest === b.rest ? a.position - b.position : a.rest > b.rest ? -1 : 1,
  );
  for (const row of byRest) {
    if (handedOut === T) break;
    row.floor += 1n;
    handedOut += 1n;
  }
  return rows.map((r) => sign * Number(r.floor) + 0); // + 0 turns -0 into 0
}

function quantity(key: RefKey, unit: RefUnit, persons: number): bigint {
  switch (key.type) {
    case 'area':
      return BigInt(unit.areaCentiM2);
    case 'persons':
      return BigInt(persons);
    case 'units':
      return 1n;
    case 'mea':
      if (unit.mea === undefined) throw new Error('reference: missing MEA');
      return BigInt(unit.mea);
    case 'consumption':
    case 'customRatio': {
      const v = key.byUnit[unit.id];
      if (v === undefined) throw new Error('reference: missing unit value');
      return BigInt(v);
    }
    case 'direct':
      return unit.id === key.unitId ? 1n : 0n;
    case 'fixedAmounts':
    case 'heatingSplit':
    case 'consumptionByParty':
      throw new Error(`reference: ${key.type} has no single quantity`);
  }
}

// ---------- the calculation ----------

export function referenceStatement(input: RefInput): RefResult {
  const days = eachDay(input.period.start, input.period.end);
  const shares = new Map<string, Map<string, number>>(); // party → costItemId → cents
  const add = (party: string, itemId: string, cents: number) => {
    const m = shares.get(party) ?? new Map<string, number>();
    m.set(itemId, (m.get(itemId) ?? 0) + cents);
    shares.set(party, m);
  };
  let landlordTotal = 0;

  const labourShares = new Map<string, Map<string, number>>(); // party → costItemId → cents

  for (const item of input.costItems) {
    if (NON_ALLOCATABLE.has(item.category) || !item.agreedInLease) {
      landlordTotal += item.amount;
      continue;
    }
    // Step 1: amount per party (insertion order = order of first appearance).
    const amountByParty = new Map<string, number>();
    const bump = (party: string, cents: number) =>
      amountByParty.set(party, (amountByParty.get(party) ?? 0) + cents);
    // Weights per party, only for a single weighted key (used again for the LR-09 split).
    let weightsForLabour: Map<string, bigint> | null = null;

    if (item.key.type === 'consumptionByParty') {
      // Readings per party are the weights directly (no days). Every billed tenancy needs one.
      const readings = item.key.readings;
      for (const t of input.tenancies) {
        const billed =
          t.ownUse !== true &&
          days.some((day) => t.start <= day && (t.end === null || day <= t.end));
        const hasReading = readings.some(
          (r) => r.party.kind === 'tenancy' && r.party.tenancyId === t.id,
        );
        if (billed !== hasReading) throw new Error('reference: readings do not match tenancies');
      }
      const names = readings.map((r) =>
        r.party.kind === 'landlord' ? 'landlord' : `tenancy:${r.party.tenancyId}`,
      );
      // T-44b: with a percentage, first cut the item into a readings part and an area part.
      const pct = item.key.consumptionPercent;
      const [readingsAmount = 0, areaAmount = 0] =
        pct === undefined
          ? [item.amount, 0]
          : hamilton(item.amount, [BigInt(pct), BigInt(100 - pct)]);
      const amounts = hamilton(
        readingsAmount,
        readings.map((r) => BigInt(r.value)),
      );
      names.forEach((n, i) => {
        bump(n, amounts[i] ?? 0);
      });
      if (pct === undefined) {
        weightsForLabour = new Map(names.map((n, i) => [n, BigInt(readings[i]?.value ?? 0)]));
      } else {
        // Area part: m² for every day each unit is occupied (vacancy → landlord), plain loop.
        const areaDays = new Map<string, bigint>();
        for (const unit of input.property.units) {
          for (const day of days) {
            const id = partyId(occupantOn(day, unit.id, input.tenancies));
            areaDays.set(id, (areaDays.get(id) ?? 0n) + BigInt(unit.areaCentiM2));
          }
        }
        const areaParties = [...areaDays.keys()];
        const areaShares = hamilton(
          areaAmount,
          areaParties.map((p) => areaDays.get(p) ?? 0n),
        );
        areaParties.forEach((p, i) => {
          bump(p, areaShares[i] ?? 0);
        });
      }
    } else if (item.key.type === 'fixedAmounts') {
      for (const { party, amount } of item.key.amounts) {
        if (party.kind === 'tenancy') {
          const t = input.tenancies.find((x) => x.id === party.tenancyId);
          const active =
            t !== undefined &&
            days.some((day) => t.start <= day && (t.end === null || day <= t.end));
          if (!active || t.ownUse === true)
            throw new Error('reference: fixed amount for a tenancy without days in the period');
        }
        bump(party.kind === 'landlord' ? 'landlord' : `tenancy:${party.tenancyId}`, amount);
      }
    } else {
      // Manual heating: split into consumption part and area part first, then each part day by day.
      const jobs: { key: RefKey; amount: number }[] =
        item.key.type === 'heatingSplit'
          ? (() => {
              const pct = item.key.consumptionPercent;
              const [c = 0, a = 0] = hamilton(item.amount, [BigInt(pct), BigInt(100 - pct)]);
              return [
                { key: { type: 'consumption' as const, byUnit: item.key.byUnit }, amount: c },
                { key: { type: 'area' as const }, amount: a },
              ];
            })()
          : [{ key: item.key, amount: item.amount }];

      for (const job of jobs) {
        // Day by day: accumulate quantity-days per party, in order of first appearance per unit.
        const weightByParty = new Map<string, bigint>();
        for (const unit of input.property.units) {
          for (const day of days) {
            const occupant = occupantOn(day, unit.id, input.tenancies);
            const persons = occupant ? (valueOn(occupant.personCounts, day)?.persons ?? 0) : 0;
            const id = partyId(occupant);
            weightByParty.set(id, (weightByParty.get(id) ?? 0n) + quantity(job.key, unit, persons));
          }
        }
        const parties = [...weightByParty.keys()];
        const amounts = hamilton(
          job.amount,
          parties.map((p) => weightByParty.get(p) ?? 0n),
        );
        parties.forEach((p, i) => {
          bump(p, amounts[i] ?? 0);
        });
        if (jobs.length === 1) weightsForLabour = weightByParty;
      }
    }

    // Step 2 (LR-09): split the labour part in the same proportions as the item: by the key's
    // weights for a single weighted key, otherwise by the absolute amounts per party.
    const labour = item.householdServicesLabour ?? 0;
    if (labour > 0) {
      const parties = [...amountByParty.keys()];
      const basis = parties.map((p) =>
        weightsForLabour
          ? (weightsForLabour.get(p) ?? 0n)
          : BigInt(Math.abs(amountByParty.get(p) ?? 0)),
      );
      if (basis.some((w) => w > 0n)) {
        const parts = hamilton(labour, basis);
        parties.forEach((p, i) => {
          const m = labourShares.get(p) ?? new Map<string, number>();
          m.set(item.id, parts[i] ?? 0);
          labourShares.set(p, m);
        });
      }
    }

    // Step 3: book the amounts. Landlord, or a lease that does not pass this category on → landlord.
    for (const [party, cents] of amountByParty) {
      if (party === 'landlord' || leaseExcludes(input, party, item.category)) {
        landlordTotal += cents;
        labourShares.get(party)?.delete(item.id); // no tax line for a share the tenant never pays
      } else add(party, item.id, cents);
    }
  }

  const tenancies: RefTenancyResult[] = [];
  for (const t of input.tenancies) {
    if (t.ownUse === true) continue; // own use: no statement
    const activeDays = days.filter((day) => t.start <= day && (t.end === null || day <= t.end));
    if (activeDays.length === 0) continue;

    // Advances: per month, sum monthly/monthLength for each active day, round half up once per month.
    const perMonth = new Map<string, { num: bigint; den: bigint }>();
    for (const day of activeDays) {
      const level = valueOn(t.advancePayments, day)?.monthly ?? 0;
      const month = day.slice(0, 7);
      const entry = perMonth.get(month) ?? { num: 0n, den: BigInt(monthLength(day)) };
      entry.num += BigInt(level);
      perMonth.set(month, entry);
    }
    let scheduled = 0;
    for (const { num, den } of perMonth.values()) {
      const q = num / den;
      const r = num % den;
      scheduled += Number(2n * r >= den ? q + 1n : q);
    }
    const advances = input.advancesReceived?.[t.id] ?? scheduled;

    const lineMap = shares.get(`tenancy:${t.id}`) ?? new Map<string, number>();
    const lines = Object.fromEntries(lineMap);
    const totalShare = [...lineMap.values()].reduce((a, b) => a + b, 0);
    const labourMap = labourShares.get(`tenancy:${t.id}`);
    tenancies.push({
      tenancyId: t.id,
      lines,
      totalShare,
      advances,
      balance: totalShare - advances,
      ...(labourMap && labourMap.size > 0
        ? { householdServices: Object.fromEntries(labourMap) }
        : {}),
    });
  }

  return { tenancies, landlordTotal };
}
