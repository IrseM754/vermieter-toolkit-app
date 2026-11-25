/**
 * Advance payments (Vorauszahlungen) per tenancy for a billing period (T-18), see LR-15 (VERIFY).
 *
 * Scheduled amount ("Soll"): for every calendar month that overlaps the tenancy within the billing
 * period, each advance level in force contributes  monthly × coveredDays / daysInMonth.
 * A fully covered month with one level contributes exactly the monthly amount. Each month's total is
 * rounded to whole cents (half up) once. If the statement records the advances actually received for
 * this tenancy (`received`), that amount is used instead (e.g. when the tenant paid less or more).
 * The received amount belongs to one statement, not to the tenancy, so it never leaks into other years.
 */
import {
  addDays,
  daysInclusive,
  daysInMonth,
  endOfMonth,
  interval,
  makeDate,
  maxDate,
  minDate,
  overlap,
  type DateInterval,
  type IsoDate,
} from './dates';
import type { Tenancy } from './domain';
import { cents, sumCents, type Cents } from './money';

export interface AdvanceMonth {
  /** "YYYY-MM" */
  readonly month: string;
  readonly coveredDays: number;
  readonly daysInMonth: number;
  /** Rounded scheduled amount for this month. */
  readonly amount: Cents;
}

export interface AdvanceSummary {
  readonly tenancyId: string;
  readonly scheduled: Cents;
  readonly months: readonly AdvanceMonth[];
  /** Amount deducted in the statement: the override if present, otherwise `scheduled`. */
  readonly credited: Cents;
  readonly source: 'scheduled' | 'override';
}

/** Round a non-negative fraction numerator/denominator to the nearest integer, halves up. */
function roundHalfUp(numerator: bigint, denominator: bigint): bigint {
  return (2n * numerator + denominator) / (2n * denominator);
}

function monthStarts(range: DateInterval): IsoDate[] {
  const starts: IsoDate[] = [];
  let cursor = makeDate(Number(range.start.slice(0, 4)), Number(range.start.slice(5, 7)), 1);
  while (cursor <= range.end) {
    starts.push(cursor);
    cursor = addDays(endOfMonth(cursor), 1);
  }
  return starts;
}

/** The tenancy's days within the billing period, or null if none. */
export function tenancyRangeInPeriod(tenancy: Tenancy, period: DateInterval): DateInterval | null {
  const end = tenancy.end ?? period.end;
  if (end < tenancy.start) return null;
  return overlap(interval(tenancy.start, end), period);
}

export function summarizeAdvances(
  tenancy: Tenancy,
  period: DateInterval,
  received?: Cents,
): AdvanceSummary {
  const range = tenancyRangeInPeriod(tenancy, period);
  const months: AdvanceMonth[] = [];

  if (range) {
    for (const monthStart of monthStarts(range)) {
      const monthEnd = endOfMonth(monthStart);
      const covered: DateInterval = {
        start: maxDate(monthStart, range.start),
        end: minDate(monthEnd, range.end),
      };
      const monthDays = daysInMonth(Number(monthStart.slice(0, 4)), Number(monthStart.slice(5, 7)));

      // Sum of monthly × days over the advance levels in force during `covered`.
      let numerator = 0n;
      tenancy.advancePayments.forEach((level, index) => {
        const next = tenancy.advancePayments[index + 1];
        const levelEnd = next ? addDays(next.from, -1) : covered.end;
        const part =
          levelEnd < level.from ? null : overlap(interval(level.from, levelEnd), covered);
        if (part) numerator += BigInt(level.monthly) * BigInt(daysInclusive(part));
      });

      months.push({
        month: monthStart.slice(0, 7),
        coveredDays: daysInclusive(covered),
        daysInMonth: monthDays,
        amount: cents(Number(roundHalfUp(numerator, BigInt(monthDays)))),
      });
    }
  }

  const scheduled = sumCents(months.map((m) => m.amount));
  return {
    tenancyId: tenancy.id,
    scheduled,
    months,
    credited: received ?? scheduled,
    source: received === undefined ? 'scheduled' : 'override',
  };
}
