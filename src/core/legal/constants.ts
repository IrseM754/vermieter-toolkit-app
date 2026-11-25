/**
 * Legal constants. Every value references an entry in docs/LEGAL_RULES.md by ID (CLAUDE.md §3).
 * Never add a legal value here without a matching LR entry.
 *
 * RULE_STATUS mirrors the status in docs/LEGAL_RULES.md; a test keeps both in sync. Only Wakom
 * changes a status to OK in the document — then update the mirror here.
 */

export const RULE_IDS = [
  'LR-01',
  'LR-02',
  'LR-03',
  'LR-04',
  'LR-05',
  'LR-06',
  'LR-07',
  'LR-08',
  'LR-09',
  'LR-10',
  'LR-11',
  'LR-12',
  'LR-13',
  'LR-14',
  'LR-15',
  'LR-16',
] as const;

export type RuleId = (typeof RULE_IDS)[number];
export type RuleStatus = 'VERIFY' | 'OK';

export const RULE_STATUS: Readonly<Record<RuleId, RuleStatus>> = {
  'LR-01': 'VERIFY',
  'LR-02': 'VERIFY',
  'LR-03': 'VERIFY',
  'LR-04': 'VERIFY',
  'LR-05': 'VERIFY',
  'LR-06': 'VERIFY',
  'LR-07': 'VERIFY',
  'LR-08': 'VERIFY',
  'LR-09': 'VERIFY',
  'LR-10': 'VERIFY',
  'LR-11': 'VERIFY',
  'LR-12': 'VERIFY',
  'LR-13': 'VERIFY',
  'LR-14': 'VERIFY',
  'LR-15': 'VERIFY',
  'LR-16': 'VERIFY',
};

/** Rules among `used` that are not yet confirmed (status VERIFY), sorted and de-duplicated. */
export function unverifiedRules(
  used: Iterable<RuleId>,
  status: Readonly<Record<RuleId, RuleStatus>> = RULE_STATUS,
): RuleId[] {
  const result = new Set<RuleId>();
  for (const id of used) if (status[id] !== 'OK') result.add(id);
  return [...result].sort();
}

/** True if any of the given rules is still VERIFY → UI shows "Regel noch nicht geprüft". */
export function usesUnverifiedRule(
  used: Iterable<RuleId>,
  status: Readonly<Record<RuleId, RuleStatus>> = RULE_STATUS,
): boolean {
  return unverifiedRules(used, status).length > 0;
}

// LR-01 — allocatable categories, § 2 Nr. 1–17 BetrKV. Values are stable storage keys.
export const BETRKV_CATEGORIES = [
  { key: 'grundsteuer', nr: 1, label: 'Grundsteuer / laufende öffentliche Lasten' },
  { key: 'wasserversorgung', nr: 2, label: 'Wasserversorgung' },
  { key: 'entwaesserung', nr: 3, label: 'Entwässerung' },
  { key: 'heizung', nr: 4, label: 'Heizung' },
  { key: 'warmwasser', nr: 5, label: 'Warmwasser' },
  { key: 'heizung_warmwasser_verbunden', nr: 6, label: 'Verbundene Heiz- und Warmwasseranlagen' },
  { key: 'aufzug', nr: 7, label: 'Aufzug' },
  { key: 'strassenreinigung_muell', nr: 8, label: 'Straßenreinigung und Müllbeseitigung' },
  { key: 'gebaeudereinigung', nr: 9, label: 'Gebäudereinigung und Ungezieferbekämpfung' },
  { key: 'gartenpflege', nr: 10, label: 'Gartenpflege' },
  { key: 'beleuchtung', nr: 11, label: 'Beleuchtung' },
  { key: 'schornsteinreinigung', nr: 12, label: 'Schornsteinreinigung' },
  { key: 'versicherung', nr: 13, label: 'Sach- und Haftpflichtversicherung' },
  { key: 'hauswart', nr: 14, label: 'Hauswart' },
  { key: 'antenne_breitband', nr: 15, label: 'Gemeinschafts-Antenne / Breitband / Glasfaser' },
  { key: 'waeschepflege', nr: 16, label: 'Einrichtungen für die Wäschepflege' },
  { key: 'sonstige', nr: 17, label: 'Sonstige Betriebskosten' },
] as const;

export type BetrKvCategoryKey = (typeof BETRKV_CATEGORIES)[number]['key'];

/** LR-01: categories that must trigger "warn and ask the user" (No. 15 changed in 2024; No. 17 needs explicit lease mention). */
export const CATEGORIES_REQUIRING_CONFIRMATION: readonly BetrKvCategoryKey[] = [
  'antenne_breitband',
  'sonstige',
];

// LR-05 — not operating costs (§ 1 Abs. 2 BetrKV). Entered so they can be recognised and excluded.
export const NON_ALLOCATABLE_CATEGORIES = [
  { key: 'verwaltung', label: 'Verwaltungskosten (z. B. Verwaltergebühr, Kontoführung)' },
  { key: 'instandhaltung', label: 'Instandhaltung / Instandsetzung / Erhaltungsrücklage' },
] as const;

export type NonAllocatableCategoryKey = (typeof NON_ALLOCATABLE_CATEGORIES)[number]['key'];

/** LR-02 / LR-14: maximum billing period length in calendar months. */
export const MAX_BILLING_PERIOD_MONTHS = 12;

/** LR-03 / LR-14: statement deadline = end of this many months after the end of the billing period. */
export const STATEMENT_DEADLINE_MONTHS = 12;

/** LR-03: start warning this many months before the deadline (app policy written into LR-03). */
export const DEADLINE_WARNING_MONTHS_BEFORE = 2;

/** LR-13 / LR-14: tenant objection period in months after receipt of the statement. */
export const OBJECTION_PERIOD_MONTHS = 12;

/** LR-07: consumption-based share of heating / hot-water costs, in percent (§§ 7, 8 HeizkostenV). */
export const HEATING_CONSUMPTION_SHARE_MIN_PERCENT = 50;
export const HEATING_CONSUMPTION_SHARE_MAX_PERCENT = 70;

/** LR-07: tenant's reduction right if not billed by consumption although required (§ 12 HeizkostenV). */
export const HEATING_NON_CONSUMPTION_REDUCTION_PERCENT = 15;

/** LR-10 (Phase 5): deposit at most this many monthly rents excl. operating costs (§ 551 BGB). */
export const DEPOSIT_MAX_MONTHLY_RENTS = 3;
export const DEPOSIT_INSTALMENTS = 3;

/**
 * LR-01, § 2 Nr. 15 a/b BetrKV: cable-TV usage fees, copyright fees for Kabelweitersendung and
 * Breitband-Grundgebühren were allocatable only "bis zum 30. Juni 2024".
 */
export const NR15_CABLE_FEES_ALLOCATABLE_UNTIL = '2024-06-30';

/** LR-01, last sentence of § 2 BetrKV: Nr. 15 a and b do not apply to installations built from this date. */
export const NR15_AB_NOT_FOR_INSTALLATIONS_FROM = '2021-12-01';
