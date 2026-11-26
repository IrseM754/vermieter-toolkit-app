/**
 * Domain model for one Betriebskostenabrechnung. zod schemas are the single source of truth;
 * the TypeScript types are inferred from them. Parsed values carry branded IsoDate / Cents types.
 *
 * Quantities that can be fractional are stored as integers in a fixed unit:
 * - area in 1/100 m² (`areaCentiM2`: 65,50 m² → 6550)
 * - MEA (Miteigentumsanteile) as integer shares (e.g. 125 of 1000)
 * - consumption as integer meter units chosen by the user (e.g. litres, kWh × 10)
 */
import { z } from 'zod';
import { isIsoDate, type IsoDate } from './dates';
import { cents, type Cents } from './money';
import { BETRKV_CATEGORIES, NON_ALLOCATABLE_CATEGORIES } from './legal/constants';

// ---------- primitives ----------

export const idSchema = z.string().min(1).max(100);

/**
 * Plausibility bounds (not legal values). They keep every downstream calculation far away from
 * calendar edges (year 9999 + 12 months) and from Number.MAX_SAFE_INTEGER when summing amounts.
 */
export const MIN_SUPPORTED_DATE = '1900-01-01';
export const MAX_SUPPORTED_DATE = '2200-12-31';
/** 1 billion euro per single amount. */
export const MAX_ABS_AMOUNT_CENTS = 100_000_000_000;

export const isoDateSchema = z
  .string()
  .refine(isIsoDate, { message: 'Ungültiges Datum (erwartet JJJJ-MM-TT)' })
  .refine((value) => value >= MIN_SUPPORTED_DATE && value <= MAX_SUPPORTED_DATE, {
    message: 'Datum muss zwischen 1900 und 2200 liegen',
  })
  .transform((value) => value as IsoDate);

export const centsSchema = z
  .number()
  .refine(Number.isSafeInteger, { message: 'Betrag muss ganze Cent sein' })
  .refine((value) => Math.abs(value) <= MAX_ABS_AMOUNT_CENTS, {
    message: 'Betrag ist unplausibel hoch',
  })
  .transform((value) => cents(value));

export const nonNegativeCentsSchema = centsSchema.refine((value: Cents) => value >= 0, {
  message: 'Betrag darf nicht negativ sein',
});

const nonNegativeInt = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const positiveInt = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);

export const dateIntervalSchema = z
  .object({ start: isoDateSchema, end: isoDateSchema })
  .refine((r) => r.start <= r.end, { message: 'Ende liegt vor dem Beginn', path: ['end'] });

// ---------- property & units ----------

export const unitSchema = z.object({
  id: idSchema,
  label: z.string().min(1).max(200), // e.g. "EG links", "Zimmer 2"
  areaCentiM2: positiveInt, // Wohnfläche in 1/100 m²
  mea: nonNegativeInt.optional(), // Miteigentumsanteile (WEG)
});

/** A postal address for letters (T-22.12). */
export const postalAddressSchema = z.object({
  name: z.string().min(1).max(200),
  street: z.string().min(1).max(200),
  zip: z.string().min(1).max(20),
  city: z.string().min(1).max(200),
});

export const propertySchema = z
  .object({
    id: idSchema,
    name: z.string().min(1).max(200),
    street: z.string().max(200),
    zip: z.string().max(20),
    city: z.string().max(200),
    meaTotal: positiveInt.optional(), // e.g. 1000 (only needed for the MEA key)
    units: z.array(unitSchema).min(1),
    /** Sender on the statement letter (the landlord of this property). */
    landlord: postalAddressSchema.optional(),
  })
  .superRefine((property, ctx) => {
    const seen = new Set<string>();
    property.units.forEach((unit, index) => {
      if (seen.has(unit.id)) {
        ctx.addIssue({
          code: 'custom',
          message: 'Doppelte Einheiten-ID',
          path: ['units', index, 'id'],
        });
      }
      seen.add(unit.id);
    });
  });

// ---------- tenancies ----------

/** From `from` on (inclusive) until the next entry, the unit is occupied by `persons` people. */
export const personCountPeriodSchema = z.object({
  from: isoDateSchema,
  persons: nonNegativeInt,
});

/** From `from` on (inclusive) the monthly advance payment is `monthly` cents. */
export const advancePaymentPeriodSchema = z.object({
  from: isoDateSchema,
  monthly: nonNegativeCentsSchema,
});

function strictlyAscendingFrom(entries: readonly { from: string }[]): boolean {
  return entries.every((entry, i) => i === 0 || (entries[i - 1]?.from ?? '') < entry.from);
}

// ---------- cost categories (needed by tenancies and cost items) ----------

const betrKvKeys = BETRKV_CATEGORIES.map((c) => c.key) as [string, ...string[]];
const nonAllocatableKeys = NON_ALLOCATABLE_CATEGORIES.map((c) => c.key) as [string, ...string[]];

export const costCategorySchema = z.enum([...betrKvKeys, ...nonAllocatableKeys] as [
  string,
  ...string[],
]);

export const tenancySchema = z
  .object({
    id: idSchema,
    unitId: idSchema,
    tenantNames: z.array(z.string().min(1).max(200)).min(1),
    start: isoDateSchema,
    end: isoDateSchema.nullable(), // null = ongoing
    personCounts: z.array(personCountPeriodSchema).min(1),
    advancePayments: z.array(advancePaymentPeriodSchema),
    /**
     * Eigennutzung: the landlord (or family, free of charge) lives in the unit. Occupies the unit with
     * its person counts, all shares go to the landlord, no statement is produced (LR-11, T-22.5).
     */
    ownUse: z.boolean().optional(),
    /**
     * Cost categories the lease allows to be passed on to this tenant (LR-01, T-22.4). Not set =
     * not recorded yet, every category counts as agreed (the item-level flag still applies). Set =
     * the tenant's share of any other category is borne by the landlord, never by other tenants.
     */
    agreedCategories: z.array(costCategorySchema).optional(),
    /** Where to send the statement if not to the rented unit (e.g. after moving out). */
    mailingAddress: postalAddressSchema.omit({ name: true }).optional(),
  })
  .superRefine((t, ctx) => {
    if (t.end !== null && t.end < t.start) {
      ctx.addIssue({ code: 'custom', message: 'Mietende liegt vor Mietbeginn', path: ['end'] });
    }
    if (!strictlyAscendingFrom(t.personCounts)) {
      ctx.addIssue({
        code: 'custom',
        message: 'Personenzahlen nicht aufsteigend sortiert',
        path: ['personCounts'],
      });
    }
    if (!strictlyAscendingFrom(t.advancePayments)) {
      ctx.addIssue({
        code: 'custom',
        message: 'Vorauszahlungen nicht aufsteigend sortiert',
        path: ['advancePayments'],
      });
    }
    const firstPersons = t.personCounts[0];
    if (firstPersons && firstPersons.from > t.start) {
      ctx.addIssue({
        code: 'custom',
        message: 'Personenzahl muss ab Mietbeginn angegeben sein',
        path: ['personCounts', 0, 'from'],
      });
    }
    const firstAdvance = t.advancePayments[0];
    if (firstAdvance && firstAdvance.from > t.start) {
      ctx.addIssue({
        code: 'custom',
        message: 'Vorauszahlung muss ab Mietbeginn angegeben sein',
        path: ['advancePayments', 0, 'from'],
      });
    }
  });

// ---------- costs & distribution keys ----------

const unitWeightsSchema = z.record(idSchema, nonNegativeInt);

/** Who receives a share: a tenancy, or the landlord (vacancy, own use). */
export const partyRefSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('tenancy'), tenancyId: idSchema }),
  z.object({ kind: z.literal('landlord') }),
]);

export const distributionKeySchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('area') }), // Wohnfläche × Tage (LR-06 default)
  z.object({ type: z.literal('persons') }), // Personentage (LR-11: vacancy = 0 persons)
  z.object({ type: z.literal('units') }), // Einheiten × Tage
  z.object({ type: z.literal('mea') }), // MEA × Tage
  // Recorded consumption per unit (e.g. water meter); within a unit split by days.
  z.object({ type: z.literal('consumption'), byUnit: unitWeightsSchema }),
  // 100 % to one unit; within the unit split by days.
  z.object({ type: z.literal('direct'), unitId: idSchema }),
  // Ratio agreed in the lease per unit; × days.
  z.object({ type: z.literal('customRatio'), byUnit: unitWeightsSchema }),
  // Heating / hot water entered manually (LR-07): consumptionPercent of the amount by recorded
  // consumption per unit, the rest by Wohnfläche; both × days.
  z.object({
    type: z.literal('heatingSplit'),
    consumptionPercent: z.number().int().min(0).max(100),
    byUnit: unitWeightsSchema,
  }),
  // Recorded consumption per PARTY (tenancy or landlord), e.g. after an interim reading on tenant
  // change (§ 9b HeizkostenV, LR-12). Weight = the reading itself, not × days (T-22.13a).
  z.object({
    type: z.literal('consumptionByParty'),
    readings: z
      .array(z.object({ party: partyRefSchema, value: nonNegativeInt }))
      .min(1)
      .refine(
        (rs) => new Set(rs.map((r) => partyKey(r.party))).size === rs.length,
        'Jede Partei darf nur einen Zählerwert haben',
      ),
    // T-44b: with a percentage, only that part goes by the readings and the rest by Wohnfläche ×
    // days, like heatingSplit (LR-07). Without it, 100 % goes by the readings.
    consumptionPercent: z.number().int().min(0).max(100).optional(),
  }),
  // Fixed amounts per party, e.g. heating result from ista/Techem (LR-07, LR-12). Must sum to the item.
  z.object({
    type: z.literal('fixedAmounts'),
    amounts: z.array(z.object({ party: partyRefSchema, amount: centsSchema })).min(1),
  }),
]);

export const costItemSchema = z.object({
  id: idSchema,
  category: costCategorySchema,
  label: z.string().min(1).max(200),
  /** Total cost of the item for the whole building, attributable to the billing period. */
  amount: centsSchema,
  key: distributionKeySchema,
  /** User confirmed: allocation of this item is agreed in the lease (LR-01; esp. Nr. 15 and 17). */
  agreedInLease: z.boolean(),
  /** Optional: labour/travel part for § 35a EStG (LR-09), cents, building total. */
  householdServicesLabour: nonNegativeCentsSchema.optional(),
  /**
   * Heating / hot water only: consumption-based share in percent used by the provider, if the user
   * enters it from the provider statement (LR-07 validation).
   */
  consumptionSharePercent: z.number().int().min(0).max(100).optional(),
  note: z.string().max(2000).optional(),
});

// ---------- the statement input ----------

/** Array whose elements must have unique `id`s (duplicates would merge parties or lines). */
export function withUniqueIds<T extends z.ZodType<{ id: string }>>(element: T, what: string) {
  return z.array(element).superRefine((items, ctx) => {
    const seen = new Set<string>();
    items.forEach((item, index) => {
      if (seen.has(item.id)) {
        ctx.addIssue({
          code: 'custom',
          message: `Doppelte ${what}-ID ${item.id}`,
          path: [index, 'id'],
        });
      }
      seen.add(item.id);
    });
  });
}

export const statementInputSchema = z.object({
  property: propertySchema,
  period: dateIntervalSchema,
  tenancies: withUniqueIds(tenancySchema, 'Mietverhältnis'),
  costItems: withUniqueIds(costItemSchema, 'Kostenposition'),
  /**
   * Advances actually received per tenancy in this billing period (cents), if the user entered them.
   * Replaces the scheduled amount for that tenancy (LR-15). Stored with the statement, not the tenancy.
   */
  advancesReceived: z.record(idSchema, nonNegativeCentsSchema).optional(),
});

export type Unit = z.output<typeof unitSchema>;
export type Property = z.output<typeof propertySchema>;
export type PersonCountPeriod = z.output<typeof personCountPeriodSchema>;
export type AdvancePaymentPeriod = z.output<typeof advancePaymentPeriodSchema>;
export type Tenancy = z.output<typeof tenancySchema>;
export type CostCategory = z.output<typeof costCategorySchema>;
export type PartyRef = z.output<typeof partyRefSchema>;
export type DistributionKey = z.output<typeof distributionKeySchema>;
export type DistributionKeyType = DistributionKey['type'];
export type CostItem = z.output<typeof costItemSchema>;
export type CostItemInput = z.input<typeof costItemSchema>;
export type DistributionKeyInput = z.input<typeof distributionKeySchema>;
export type StatementInputRaw = z.input<typeof statementInputSchema>;
export type StatementInput = z.output<typeof statementInputSchema>;

export function isNonAllocatableCategory(category: CostCategory): boolean {
  return (nonAllocatableKeys as readonly string[]).includes(category);
}

export function partyKey(party: PartyRef): string {
  return party.kind === 'landlord' ? 'landlord' : `tenancy:${party.tenancyId}`;
}

export const LANDLORD: PartyRef = { kind: 'landlord' };
