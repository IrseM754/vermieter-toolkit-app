/**
 * Validation engine (T-20). Pure function of the statement input and "today" (passed in; core has no
 * clock). Produces issues with a severity:
 *   error → the statement cannot be finalised
 *   warn  → finalising needs explicit confirmation
 *   info  → shown for information
 * Messages are German (UI language). Each issue lists the legal rules it relies on.
 */
import {
  addDays,
  addMonthsClamped,
  daysInclusive,
  formatGermanDate,
  isLongerThanMonths,
  lastDayOfMonthPeriod,
  type DateInterval,
  type IsoDate,
} from './dates';
import {
  isNonAllocatableCategory,
  partyKey,
  type CostCategory,
  type CostItem,
  type StatementInput,
} from './domain';
import {
  BETRKV_CATEGORIES,
  CATEGORIES_REQUIRING_CONFIRMATION,
  DEADLINE_WARNING_MONTHS_BEFORE,
  HEATING_CONSUMPTION_SHARE_MAX_PERCENT,
  HEATING_CONSUMPTION_SHARE_MIN_PERCENT,
  HEATING_NON_CONSUMPTION_REDUCTION_PERCENT,
  MAX_BILLING_PERIOD_MONTHS,
  NR15_AB_NOT_FOR_INSTALLATIONS_FROM,
  NR15_CABLE_FEES_ALLOCATABLE_UNTIL,
  STATEMENT_DEADLINE_MONTHS,
  type RuleId,
} from './legal/constants';
import { addCents, formatEuro, ZERO_CENTS, type Cents } from './money';
import { buildOccupancy, findOccupancyProblems } from './occupancy';
import { tenancyRangeInPeriod } from './advances';
import {
  computeStatement,
  exclusionReason,
  type StatementProblem,
  type TenancyStatement,
} from './statement';

export type Severity = 'error' | 'warn' | 'info';

export interface ValidationIssue {
  readonly severity: Severity;
  /** Stable machine-readable code, e.g. "period.tooLong". */
  readonly code: string;
  readonly message: string;
  readonly rules: readonly RuleId[];
  readonly costItemId?: string;
  readonly tenancyId?: string;
  readonly unitId?: string;
}

export interface ValidationOptions {
  /** Today's date, used for the deadline check (LR-03). */
  readonly today: IsoDate;
  /** Previous period's amount per cost category, for the year-over-year check. */
  readonly previousAmountsByCategory?: Readonly<Partial<Record<CostCategory, Cents>>>;
}

const HEATING_CATEGORIES: readonly CostCategory[] = [
  'heizung',
  'warmwasser',
  'heizung_warmwasser_verbunden',
];

/** Labels that suggest a non-allocatable cost booked under an allocatable category (LR-05). */
const NON_ALLOCATABLE_HINTS = [
  'verwalt',
  'reparatur',
  'instandhalt',
  'instandsetz',
  'rücklage',
  'ruecklage',
  'kontoführ',
  'kontofuehr',
  'bankgebühr',
  'bankgebuehr',
  'porto',
];

/**
 * Statement deadline (LR-03, LR-14): a period of 12 months that starts the day after the billing
 * period ends (§§ 187 Abs. 2, 188 Abs. 2 BGB reading). This is the EARLIER of the two readings in
 * HUMAN_QUEUE #5 and therefore the safe default until LR-14 is confirmed:
 * 31.12.2025 → 31.12.2026; 15.07.2025 → 15.07.2026 (not 31.07.2026).
 */
export function statementDeadline(period: DateInterval): IsoDate {
  return lastDayOfMonthPeriod(addDays(period.end, 1), STATEMENT_DEADLINE_MONTHS);
}

function checkPeriod(period: DateInterval): ValidationIssue[] {
  if (isLongerThanMonths(period, MAX_BILLING_PERIOD_MONTHS)) {
    return [
      {
        severity: 'error',
        code: 'period.tooLong',
        message: `Der Abrechnungszeitraum (${formatGermanDate(period.start)}–${formatGermanDate(period.end)}) ist länger als 12 Monate. Über Betriebskosten ist jährlich abzurechnen.`,
        rules: ['LR-02', 'LR-14'],
      },
    ];
  }
  if (period.end < lastDayOfMonthPeriod(period.start, MAX_BILLING_PERIOD_MONTHS)) {
    return [
      {
        severity: 'info',
        code: 'period.shorterThanYear',
        message: `Der Abrechnungszeitraum umfasst nur ${String(daysInclusive(period))} Tage (kürzer als 12 Monate). Das ist z. B. im ersten Jahr oder bei einer Umstellung möglich.`,
        rules: ['LR-02', 'LR-14'],
      },
    ];
  }
  return [];
}

function checkDeadline(period: DateInterval, today: IsoDate): ValidationIssue[] {
  if (today <= period.end) {
    return [
      {
        severity: 'error',
        code: 'period.notEnded',
        message: `Der Abrechnungszeitraum endet erst am ${formatGermanDate(period.end)}. Eine Abrechnung ist erst danach möglich, wenn alle Kosten des Zeitraums feststehen.`,
        rules: ['LR-02'],
      },
    ];
  }
  const deadline = statementDeadline(period);
  const warnFrom = addMonthsClamped(deadline, -DEADLINE_WARNING_MONTHS_BEFORE);
  const date = formatGermanDate(deadline);
  if (today > deadline) {
    return [
      {
        severity: 'warn',
        code: 'deadline.passed',
        message: `Die Abrechnungsfrist ist am ${date} abgelaufen. Eine Nachzahlung kann in der Regel nicht mehr verlangt werden; ein Guthaben muss trotzdem ausgezahlt werden.`,
        rules: ['LR-03', 'LR-14'],
      },
    ];
  }
  if (today >= warnFrom) {
    return [
      {
        severity: 'warn',
        code: 'deadline.soon',
        message: `Die Abrechnung muss den Mietern bis spätestens ${date} zugegangen sein.`,
        rules: ['LR-03', 'LR-14'],
      },
    ];
  }
  return [
    {
      severity: 'info',
      code: 'deadline.info',
      message: `Frist: Die Abrechnung muss den Mietern bis spätestens ${date} zugegangen sein.`,
      rules: ['LR-03', 'LR-14'],
    },
  ];
}

/** LR-01, § 2 Nr. 15 BetrKV: the message depends on whether the period lies before/after the cut-off. */
function antennaWarning(name: string, period: DateInterval): { code: string; message: string } {
  const cutoff = formatGermanDate(NR15_CABLE_FEES_ALLOCATABLE_UNTIL as IsoDate);
  const newInstallations = formatGermanDate(NR15_AB_NOT_FOR_INSTALLATIONS_FROM as IsoDate);
  const always = `Umlagefähig sind nur die Kosten, die im Mietvertrag vereinbart sind. Für Anlagen, die ab dem ${newInstallations} errichtet wurden, gelten Buchstabe a und b nicht; für Glasfaser-Verteilanlagen gelten Sonderregeln (Bereitstellungsentgelt).`;
  if (period.start > NR15_CABLE_FEES_ALLOCATABLE_UNTIL) {
    return {
      code: 'cost.antennaBroadband',
      message: `${name}: Seit dem ${formatGermanDate(addDays(NR15_CABLE_FEES_ALLOCATABLE_UNTIL as IsoDate, 1))} dürfen Kabel-TV-Nutzungsentgelte, Urheberrechtsgebühren und Breitband-Grundgebühren nicht mehr umgelegt werden; umlagefähig sind im Wesentlichen nur Betriebsstrom und Wartung. ${always}`,
    };
  }
  if (period.end > NR15_CABLE_FEES_ALLOCATABLE_UNTIL) {
    return {
      code: 'cost.antennaBroadbandSplit',
      message: `${name}: Der Zeitraum reicht über den ${cutoff} hinaus. Kabel-TV-Nutzungsentgelte und Breitband-Grundgebühren dürfen nur bis zu diesem Tag umgelegt werden; danach nur noch Betriebsstrom und Wartung. Bitte die Kosten entsprechend aufteilen. ${always}`,
    };
  }
  return {
    code: 'cost.antennaBroadbandOld',
    message: `${name}: Für diesen Zeitraum (bis zum ${cutoff}) durften Kabel-TV-Entgelte und Breitband-Grundgebühren noch umgelegt werden, wenn vereinbart. ${always}`,
  };
}

export function checkCostItem(item: CostItem, period: DateInterval): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const ref = { costItemId: item.id };
  const name = `„${item.label}“`;

  if (isNonAllocatableCategory(item.category)) {
    issues.push({
      ...ref,
      severity: 'info',
      code: 'cost.nonAllocatable',
      message: `${name} sind keine Betriebskosten (Verwaltung oder Instandhaltung) und werden nicht auf die Mieter umgelegt.`,
      rules: ['LR-05'],
    });
  } else {
    const lower = item.label.toLowerCase();
    if (NON_ALLOCATABLE_HINTS.some((hint) => lower.includes(hint))) {
      issues.push({
        ...ref,
        severity: 'warn',
        code: 'cost.looksNonAllocatable',
        message: `${name} klingt nach Verwaltungs- oder Instandhaltungskosten. Diese dürfen nicht umgelegt werden. Bitte Kategorie prüfen.`,
        rules: ['LR-05'],
      });
    }
    if (!item.agreedInLease) {
      issues.push({
        ...ref,
        severity: 'warn',
        code: 'cost.notAgreedInLease',
        message: `${name} (${formatEuro(item.amount)}) ist als „nicht im Mietvertrag vereinbart“ markiert. Sie tragen diese Kosten selbst. Falls der Mietvertrag sie doch nennt, bitte die Markierung ändern.`,
        rules: ['LR-01'],
      });
    }
  }

  if (item.category === 'antenne_breitband') {
    issues.push({ ...ref, ...antennaWarning(name, period), severity: 'warn', rules: ['LR-01'] });
  } else if ((CATEGORIES_REQUIRING_CONFIRMATION as readonly string[]).includes(item.category)) {
    issues.push({
      ...ref,
      severity: 'warn',
      code: 'cost.otherCosts',
      message: `${name}: Sonstige Betriebskosten sind nur umlagefähig, wenn sie im Mietvertrag ausdrücklich genannt sind.`,
      rules: ['LR-01'],
    });
  }

  if (item.amount === 0) {
    issues.push({
      ...ref,
      severity: 'info',
      code: 'cost.zero',
      message: `${name} hat den Betrag 0,00 €.`,
      rules: [],
    });
  } else if (item.amount < 0) {
    issues.push({
      ...ref,
      severity: 'warn',
      code: 'cost.negative',
      message: `${name} ist negativ (${formatEuro(item.amount)}). Gutschriften bitte prüfen.`,
      rules: [],
    });
  }

  if (
    HEATING_CATEGORIES.includes(item.category) &&
    item.key.type !== 'fixedAmounts' &&
    item.key.type !== 'heatingSplit' &&
    item.key.type !== 'consumption' &&
    item.key.type !== 'consumptionByParty'
  ) {
    issues.push({
      ...ref,
      severity: 'warn',
      code: 'cost.heatingNotByConsumption',
      message: `${name} wird nicht nach Verbrauch verteilt. Heiz- und Warmwasserkosten müssen zu ${String(HEATING_CONSUMPTION_SHARE_MIN_PERCENT)}–${String(HEATING_CONSUMPTION_SHARE_MAX_PERCENT)} % nach Verbrauch abgerechnet werden; sonst dürfen Mieter ihren Anteil um ${String(HEATING_NON_CONSUMPTION_REDUCTION_PERCENT)} % kürzen.`,
      rules: ['LR-07'],
    });
  }
  if (
    HEATING_CATEGORIES.includes(item.category) &&
    (item.key.type === 'consumption' ||
      (item.key.type === 'consumptionByParty' && item.key.consumptionPercent === undefined))
  ) {
    issues.push({
      ...ref,
      severity: 'warn',
      code: 'cost.heatingPureConsumption',
      message:
        name +
        ': Der Verbrauchsschlüssel verteilt 100 % nach Verbrauch. Heiz- und Warmwasserkosten werden zu ' +
        String(HEATING_CONSUMPTION_SHARE_MIN_PERCENT) +
        '–' +
        String(HEATING_CONSUMPTION_SHARE_MAX_PERCENT) +
        ' % nach Verbrauch und im Übrigen nach Fläche verteilt. Bitte den Schlüssel „Heizkosten (Verbrauch + Fläche)“ verwenden.',
      rules: ['LR-07'],
    });
  }
  const share =
    item.key.type === 'heatingSplit' ||
    (item.key.type === 'consumptionByParty' && item.key.consumptionPercent !== undefined)
      ? item.key.consumptionPercent
      : item.consumptionSharePercent;
  if (share !== undefined && HEATING_CATEGORIES.includes(item.category)) {
    if (
      share < HEATING_CONSUMPTION_SHARE_MIN_PERCENT ||
      share > HEATING_CONSUMPTION_SHARE_MAX_PERCENT
    ) {
      issues.push({
        ...ref,
        severity: 'warn',
        code: 'cost.heatingShareOutOfRange',
        message: `${name}: Verbrauchsanteil ${String(share)} % liegt außerhalb von ${String(HEATING_CONSUMPTION_SHARE_MIN_PERCENT)}–${String(HEATING_CONSUMPTION_SHARE_MAX_PERCENT)} %.`,
        rules: ['LR-07'],
      });
    }
  }

  if (item.consumptionSharePercent !== undefined && !HEATING_CATEGORIES.includes(item.category)) {
    issues.push({
      ...ref,
      severity: 'warn',
      code: 'cost.consumptionShareIgnored',
      message: `${name}: Ein Verbrauchsanteil ist nur bei Heiz- und Warmwasserkosten vorgesehen und wird hier nicht berücksichtigt.`,
      rules: ['LR-07'],
    });
  }

  // LR-09: the labour part can never exceed the cost item itself.
  const labour = item.householdServicesLabour;
  if (labour !== undefined && labour > Math.abs(item.amount)) {
    issues.push({
      ...ref,
      severity: 'error',
      code: 'cost.labourExceedsAmount',
      message: `${name}: Der Anteil für haushaltsnahe Dienstleistungen (${formatEuro(labour)}) ist höher als der Gesamtbetrag (${formatEuro(item.amount)}).`,
      rules: ['LR-09'],
    });
  }

  if (item.key.type === 'fixedAmounts') {
    // Every part must have the sign of the item (no negative parts that let others pay more).
    const wrongSign = item.key.amounts.some(
      (a) => (item.amount >= 0 && a.amount < 0) || (item.amount < 0 && a.amount > 0),
    );
    if (wrongSign) {
      issues.push({
        ...ref,
        severity: 'error',
        code: 'key.fixedAmountsSign',
        message: `${name}: Einzelbeträge dürfen nicht das entgegengesetzte Vorzeichen des Gesamtbetrags haben.`,
        rules: [],
      });
    }
  }

  return issues;
}

/** Vacancy exists but a provider result gives the landlord nothing: usually a forgotten line. */
function checkFixedAmountsVacancy(input: StatementInput): ValidationIssue[] {
  const { property, tenancies, period, costItems } = input;
  if (findOccupancyProblems(property, tenancies, period).length > 0) return [];
  const hasVacancy = buildOccupancy(property, tenancies, period).some(
    (s) => s.party.kind === 'landlord',
  );
  if (!hasVacancy) return [];
  return costItems
    .filter(
      (item) =>
        item.key.type === 'fixedAmounts' &&
        exclusionReason(item) === undefined &&
        !item.key.amounts.some((a) => a.party.kind === 'landlord'),
    )
    .map((item) => ({
      costItemId: item.id,
      severity: 'warn' as const,
      code: 'key.fixedAmountsNoVacancyShare',
      message: `„${item.label}“: Im Zeitraum stand eine Einheit leer oder wurde selbst genutzt, aber kein Einzelbetrag ist dem Vermieter zugeordnet. Bitte mit der Abrechnung des Dienstleisters vergleichen.`,
      rules: ['LR-11'] as RuleId[],
    }));
}

function unitName(input: StatementInput, unitId: string): string {
  const unit = input.property.units.find((u) => u.id === unitId);
  return unit ? `„${unit.label}“` : 'eine nicht (mehr) vorhandene Einheit';
}

/**
 * Manual heating split (heatingSplit) records consumption per UNIT; within a unit the app splits it
 * by days. On a tenant change LR-12 expects an interim reading instead (T-49.9, review M7).
 */
function checkHeatingSplitTenantChange(input: StatementInput): ValidationIssue[] {
  const { property, tenancies, period, costItems } = input;
  if (findOccupancyProblems(property, tenancies, period).length > 0) return [];
  const segments = buildOccupancy(property, tenancies, period);
  const changingUnits = property.units.filter(
    (unit) =>
      new Set(
        segments
          .filter((s) => s.unitId === unit.id && s.party.kind === 'tenancy')
          .map((s) => partyKey(s.party)),
      ).size > 1,
  );
  if (changingUnits.length === 0) return [];
  return costItems
    .filter((item) => item.key.type === 'heatingSplit' && exclusionReason(item) === undefined)
    .map((item) => ({
      costItemId: item.id,
      severity: 'warn' as const,
      code: 'cost.heatingSplitTenantChange',
      message: `„${item.label}“: In ${changingUnits.map((u) => `„${u.label}“`).join(', ')} hat der Mieter gewechselt. Der Verbrauch wird dort nach Tagen aufgeteilt. Liegt eine Zwischenablesung vor, übernehmen Sie besser die Beträge laut Heizkostenabrechnung.`,
      rules: ['LR-12'] as RuleId[],
    }));
}

/**
 * Every billed tenancy needs an entry in a provider result (T-49.3, review H3). A tenancy added
 * after the result was entered would otherwise silently pay no heating at all, while the total
 * still matches. 0 is a valid entry; a missing one is not.
 */
function checkFixedAmountsMissingTenancy(input: StatementInput): ValidationIssue[] {
  const billed = input.tenancies.filter(
    (t) => t.ownUse !== true && tenancyRangeInPeriod(t, input.period) !== null,
  );
  const issues: ValidationIssue[] = [];
  for (const item of input.costItems) {
    if (item.key.type !== 'fixedAmounts' || exclusionReason(item) !== undefined) continue;
    const key = item.key;
    for (const tenancy of billed) {
      const present = key.amounts.some(
        (a) => a.party.kind === 'tenancy' && a.party.tenancyId === tenancy.id,
      );
      if (present) continue;
      issues.push({
        costItemId: item.id,
        tenancyId: tenancy.id,
        severity: 'error',
        code: 'key.fixedAmountsMissingTenancy',
        message: `„${item.label}“: Für ${tenancy.tenantNames.join(', ')} ist kein Einzelbetrag eingetragen. Bitte die Position öffnen und den Betrag laut Abrechnung eintragen (0, falls keiner).`,
        rules: ['LR-07', 'LR-12'],
      });
    }
  }
  return issues;
}

function tenantName(input: StatementInput, tenancyId: string): string {
  const tenancy = input.tenancies.find((t) => t.id === tenancyId);
  return tenancy ? tenancy.tenantNames.join(', ') : 'ein nicht vorhandenes Mietverhältnis';
}

/** "Nobody has a share" explained for the key that was used (T-22.15). */
function allZeroReason(item: CostItem | undefined): string {
  switch (item?.key.type) {
    case 'persons':
      return 'Im Abrechnungszeitraum sind für keine Einheit Personen erfasst.';
    case 'consumption':
    case 'heatingSplit':
    case 'consumptionByParty':
      return 'Alle Verbrauchswerte sind 0. Bitte die Zählerstände bzw. Verbrauchswerte eintragen.';
    case 'customRatio':
      return 'Alle Anteile des eigenen Schlüssels sind 0.';
    case 'mea':
      return 'Alle Miteigentumsanteile sind 0.';
    default:
      return 'Nach diesem Schlüssel hat niemand einen Anteil.';
  }
}

function problemToIssue(problem: StatementProblem, input: StatementInput): ValidationIssue {
  if (problem.kind === 'occupancy') {
    const p = problem.problem;
    if (p.kind === 'unknownUnit') {
      return {
        severity: 'error',
        code: 'tenancy.unknownUnit',
        message: `Das Mietverhältnis von ${tenantName(input, p.tenancyId)} ist keiner vorhandenen Einheit zugeordnet. Bitte die Wohnung im Mietverhältnis auswählen.`,
        rules: [],
        tenancyId: p.tenancyId,
      };
    }
    return {
      severity: 'error',
      code: 'tenancy.overlap',
      message: `In ${unitName(input, p.unitId)} überschneiden sich die Mietverhältnisse von ${tenantName(input, p.tenancyIds[0])} und ${tenantName(input, p.tenancyIds[1])} (${formatGermanDate(p.from)}–${formatGermanDate(p.to)}). Bitte Ein- und Auszugsdaten prüfen.`,
      rules: [],
      unitId: p.unitId,
    };
  }
  const item = input.costItems.find((c) => c.id === problem.costItemId);
  const name = `„${item?.label ?? problem.costItemId}“`;
  const p = problem.problem;
  const ref = { costItemId: problem.costItemId };
  switch (p.kind) {
    case 'missingMea':
      return {
        ...ref,
        severity: 'error',
        code: 'key.missingMea',
        message: `${name}: Für ${unitName(input, p.unitId)} fehlen die Miteigentumsanteile (MEA).`,
        rules: [],
        unitId: p.unitId,
      };
    case 'missingUnitValue':
      return {
        ...ref,
        severity: 'error',
        code: 'key.missingUnitValue',
        message: `${name}: Für ${unitName(input, p.unitId)} fehlt der Wert im Verteilerschlüssel.`,
        rules: [],
        unitId: p.unitId,
      };
    case 'unknownUnitInKey':
      return {
        ...ref,
        severity: 'error',
        code: 'key.unknownUnit',
        message: `${name}: Der Verteilerschlüssel enthält einen Wert für eine Einheit, die es im Objekt nicht gibt.`,
        rules: [],
        unitId: p.unitId,
      };
    case 'allWeightsZero':
      return {
        ...ref,
        severity: 'error',
        code: 'key.allZero',
        message: `${name}: ${allZeroReason(item)}`,
        rules: ['LR-11'],
      };
    case 'fixedAmountsMismatch':
      return {
        ...ref,
        severity: 'error',
        code: 'key.fixedAmountsMismatch',
        message: `${name}: Die Einzelbeträge ergeben ${formatEuro(p.actual)}, der Gesamtbetrag ist aber ${formatEuro(p.expected)}.`,
        rules: [],
      };
    case 'readingUnknownTenancy':
      return {
        ...ref,
        severity: 'error',
        code: 'key.readingUnknownTenancy',
        message: `${name}: Ein Zählerwert ist ${tenantName(input, p.tenancyId)} zugeordnet, aber dieses Mietverhältnis bestand im Abrechnungszeitraum nicht (oder ist Eigennutzung).`,
        rules: ['LR-12'],
        tenancyId: p.tenancyId,
      };
    case 'readingMissing':
      return {
        ...ref,
        severity: 'error',
        code: 'key.readingMissing',
        message: `${name}: Für ${tenantName(input, p.tenancyId)} fehlt der Zählerwert. Ohne Wert würde dieser Mieter nichts zahlen und die anderen zu viel.`,
        rules: ['LR-12'],
        tenancyId: p.tenancyId,
      };
    case 'fixedAmountsUnknownTenancy':
      return {
        ...ref,
        severity: 'error',
        code: 'key.fixedAmountsUnknownTenancy',
        message: `${name}: Ein Einzelbetrag ist ${tenantName(input, p.tenancyId)} zugeordnet, aber dieses Mietverhältnis bestand im Abrechnungszeitraum nicht (oder ist Eigennutzung). Der Betrag würde auf keiner Abrechnung erscheinen.`,
        rules: [],
        tenancyId: p.tenancyId,
      };
  }
}

function categoryLabel(category: CostCategory): string {
  const known = BETRKV_CATEGORIES.find((c) => c.key === category);
  return `„${known?.label ?? category}“`;
}

/** Sum of all items per cost category, e.g. last year's totals for `previousAmountsByCategory`. */
export function amountsByCategory(
  items: readonly CostItem[],
): Partial<Record<CostCategory, Cents>> {
  const totals: Partial<Record<CostCategory, Cents>> = {};
  for (const item of items)
    totals[item.category] = addCents(totals[item.category] ?? ZERO_CENTS, item.amount);
  return totals;
}

/**
 * Year-over-year plausibility per cost category (sum of all items of that category, T-22.16):
 * more than doubled → warn; less than half, or missing entirely → warn (forgotten invoice?).
 * The factor 2 is a plausibility heuristic, not a legal value.
 */
function checkYearOverYear(input: StatementInput, options: ValidationOptions): ValidationIssue[] {
  const previousByCategory = options.previousAmountsByCategory;
  if (!previousByCategory) return [];
  const currentByCategory = amountsByCategory(input.costItems);

  const issues: ValidationIssue[] = [];
  for (const [category, previous] of Object.entries(previousByCategory) as [
    CostCategory,
    Cents | undefined,
  ][]) {
    if (previous === undefined || previous <= 0) continue;
    const current = currentByCategory[category] ?? ZERO_CENTS;
    const change = `(${formatEuro(previous)} → ${formatEuro(current)})`;
    if (current > 2 * previous) {
      issues.push({
        severity: 'warn',
        code: 'cost.yearOverYearJump',
        message: `${categoryLabel(category)}: Die Kosten haben sich gegenüber dem Vorjahr mehr als verdoppelt ${change}. Bitte Beträge prüfen.`,
        rules: [],
      });
    } else if (2 * current < previous) {
      issues.push({
        severity: 'warn',
        code: current === 0 ? 'cost.yearOverYearMissing' : 'cost.yearOverYearDrop',
        message:
          current === 0
            ? `${categoryLabel(category)}: Im Vorjahr ${formatEuro(previous)}, in diesem Jahr keine Kosten erfasst. Wurde eine Rechnung vergessen?`
            : `${categoryLabel(category)}: Die Kosten sind gegenüber dem Vorjahr auf weniger als die Hälfte gesunken ${change}. Wurde eine Rechnung vergessen?`,
        rules: [],
      });
    }
  }
  return issues;
}

function checkStructure(input: StatementInput): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const { property, period, tenancies, costItems } = input;

  if (costItems.length === 0) {
    issues.push({
      severity: 'error',
      code: 'cost.none',
      message: 'Es sind noch keine Kosten erfasst.',
      rules: [],
    });
  }

  const units = property.units;
  const meaValues = units.map((u) => u.mea);
  const usesMea = costItems.some((c) => c.key.type === 'mea');
  if (usesMea && property.meaTotal !== undefined && meaValues.every((m) => m !== undefined)) {
    const sum = meaValues.reduce<number>((s, m) => s + (m ?? 0), 0);
    if (sum !== property.meaTotal) {
      issues.push({
        severity: 'warn',
        code: 'property.meaSumMismatch',
        message: `Die MEA der erfassten Einheiten ergeben ${String(sum)}, insgesamt sind ${String(property.meaTotal)} angegeben. Werden nicht alle Einheiten erfasst, werden Kosten anderer Einheiten auf Ihre Mieter verteilt.`,
        rules: [],
      });
    }
  }

  if (findOccupancyProblems(property, tenancies, period).length === 0) {
    const segments = buildOccupancy(property, tenancies, period);
    const hasTenant = segments.some((s) => s.party.kind === 'tenancy');
    if (!hasTenant) {
      issues.push({
        severity: 'warn',
        code: 'tenancy.none',
        message: 'Im Abrechnungszeitraum gibt es kein Mietverhältnis.',
        rules: [],
      });
    }
    // Real vacancy only (landlord segments without persons); own use counts its persons.
    const hasVacancy = segments.some((s) => s.party.kind === 'landlord' && s.persons === 0);
    if (hasVacancy && costItems.some((c) => c.key.type === 'persons')) {
      issues.push({
        severity: 'info',
        code: 'key.personsWithVacancy',
        message:
          'Beim Personenschlüssel zählt eine leerstehende Einheit mit 0 Personen. Dadurch tragen die übrigen Mieter diese Kosten mit. Bitte prüfen, ob das so gewollt und vereinbart ist.',
        rules: ['LR-11'],
      });
    }
    for (const t of tenancies) {
      const own = segments.filter((s) => s.party.kind === 'tenancy' && s.party.tenancyId === t.id);
      const inPeriod = own.length > 0;
      if (!inPeriod && t.ownUse !== true) {
        issues.push({
          severity: 'info',
          code: 'tenancy.outsidePeriod',
          message: `${t.tenantNames.join(', ')} wohnte im Abrechnungszeitraum nicht in der Einheit und erhält keine Abrechnung.`,
          rules: [],
          tenancyId: t.id,
        });
      }
      if (own.some((s) => s.persons === 0) && costItems.some((c) => c.key.type === 'persons')) {
        issues.push({
          severity: 'warn',
          code: 'key.personsZeroTenant',
          message: `Für ${t.tenantNames.join(', ')} sind zeitweise 0 Personen erfasst. Beim Personenschlüssel tragen dann die übrigen Mieter diesen Anteil. Bitte Personenzahl prüfen.`,
          rules: ['LR-11'],
          tenancyId: t.id,
        });
      }
      if (
        inPeriod &&
        t.ownUse !== true &&
        t.advancePayments.length === 0 &&
        input.advancesReceived?.[t.id] === undefined
      ) {
        issues.push({
          severity: 'info',
          code: 'tenancy.noAdvances',
          message: `Für ${t.tenantNames.join(', ')} sind keine Vorauszahlungen erfasst.`,
          rules: ['LR-15'],
          tenancyId: t.id,
        });
      }
    }
  }
  return issues;
}

/**
 * LR-03 (T-22.14): after the deadline a Nachforderung is excluded unless the landlord is not
 * responsible for the delay. We cannot judge that, so each affected tenancy is flagged instead of
 * silently capping the amount.
 */
function checkLateNachzahlungen(
  statements: readonly TenancyStatement[],
  period: DateInterval,
  today: IsoDate,
): ValidationIssue[] {
  if (today <= statementDeadline(period)) return [];
  return statements
    .filter((s) => s.outcome === 'nachzahlung')
    .map((s) => ({
      severity: 'warn',
      code: 'deadline.nachzahlungExcluded',
      message: `Nachzahlung von ${formatEuro(s.balance)} für ${s.tenancy.tenantNames.join(', ')}: Nach Ablauf der Frist ist sie ausgeschlossen, außer Sie haben die Verspätung nicht zu vertreten.`,
      rules: ['LR-03', 'LR-14'],
      tenancyId: s.tenancy.id,
    }));
}

/** T-22.4: shares the landlord bears because a lease does not pass the category on. */
function checkExcludedByLease(statements: readonly TenancyStatement[]): ValidationIssue[] {
  return statements.flatMap((s) =>
    s.excludedByLease.map((line) => ({
      severity: 'info' as const,
      code: 'lease.categoryNotAgreed',
      message: `„${line.label}“: Laut Mietvertrag nicht auf ${s.tenancy.tenantNames.join(', ')} umlegbar. Den Anteil von ${formatEuro(line.share)} tragen Sie selbst; die anderen Mieter zahlen dadurch nicht mehr.`,
      rules: ['LR-01'] as RuleId[],
      tenancyId: s.tenancy.id,
      costItemId: line.costItemId,
    })),
  );
}

/**
 * The letter needs a sender (T-54.1, review H1). A final statement freezes the property, so a
 * missing sender must block finalising; otherwise no PDF could ever be created for it.
 */
export function checkSender(input: StatementInput): ValidationIssue[] {
  if (input.property.landlord !== undefined) return [];
  return [
    {
      severity: 'error',
      code: 'property.noSender',
      message:
        'Für das Schreiben an die Mieter fehlt der Absender (Ihr Name und Ihre Anschrift). Bitte beim Objekt eintragen.',
      rules: [],
    },
  ];
}

/**
 * LR-01: only categories agreed in the lease may be passed on. Without a recorded list every
 * category counts as agreed, so the user should check the lease (T-54.7, review M7).
 */
export function checkLeaseCategoriesRecorded(input: StatementInput): ValidationIssue[] {
  return input.tenancies
    .filter(
      (t) =>
        t.ownUse !== true &&
        t.agreedCategories === undefined &&
        tenancyRangeInPeriod(t, input.period) !== null,
    )
    .map((t) => ({
      severity: 'warn' as const,
      code: 'tenancy.leaseCategoriesUnknown',
      message: `Für ${t.tenantNames.join(', ')} ist nicht erfasst, welche Kostenarten der Mietvertrag umlegt. Es werden alle Kostenarten berechnet. Bitte im Mietvertrag nachsehen und beim Mietverhältnis eintragen.`,
      rules: ['LR-01' as const],
      tenancyId: t.id,
    }));
}

const SEVERITY_ORDER: Record<Severity, number> = { error: 0, warn: 1, info: 2 };

export function validateStatement(
  input: StatementInput,
  options: ValidationOptions,
): ValidationIssue[] {
  const issues: ValidationIssue[] = [
    ...checkPeriod(input.period),
    ...checkDeadline(input.period, options.today),
    ...checkStructure(input),
    ...checkSender(input),
    ...checkLeaseCategoriesRecorded(input),
    ...input.costItems.flatMap((item) => checkCostItem(item, input.period)),
    ...checkFixedAmountsVacancy(input),
    ...checkFixedAmountsMissingTenancy(input),
    ...checkHeatingSplitTenantChange(input),
    ...checkYearOverYear(input, options),
  ];
  const result = computeStatement(input);
  if (!result.ok) issues.push(...result.problems.map((p) => problemToIssue(p, input)));
  else
    issues.push(
      ...checkLateNachzahlungen(result.tenancies, input.period, options.today),
      ...checkExcludedByLease(result.tenancies),
    );
  return issues
    .map((issue, index) => ({ issue, index }))
    .sort(
      (a, b) =>
        SEVERITY_ORDER[a.issue.severity] - SEVERITY_ORDER[b.issue.severity] || a.index - b.index,
    )
    .map((x) => x.issue);
}

export function canFinalize(issues: readonly ValidationIssue[]): boolean {
  return !issues.some((i) => i.severity === 'error');
}
