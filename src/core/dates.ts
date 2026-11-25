/**
 * Calendar-date utilities on plain ISO strings (YYYY-MM-DD). No Date objects, no time zones
 * (CLAUDE.md §4). Internally dates are converted to a "day number" (days since 1970-01-01) using
 * the proleptic Gregorian calendar.
 */

declare const isoDateBrand: unique symbol;
export type IsoDate = string & { readonly [isoDateBrand]: 'IsoDate' };

/** A closed interval of calendar days: both start and end are included. */
export interface DateInterval {
  readonly start: IsoDate;
  readonly end: IsoDate;
}

export class DateError extends Error {
  override name = 'DateError';
}

const ISO_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function daysInMonth(year: number, month: number): number {
  if (month < 1 || month > 12) throw new DateError(`Invalid month ${String(month)}`);
  if (month === 2) return isLeapYear(year) ? 29 : 28;
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

interface Ymd {
  year: number;
  month: number;
  day: number;
}

function splitIso(value: string): Ymd | null {
  const match = ISO_PATTERN.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1 || month < 1 || month > 12) return null;
  if (day < 1 || day > daysInMonth(year, month)) return null;
  return { year, month, day };
}

export function isIsoDate(value: string): value is IsoDate {
  return splitIso(value) !== null;
}

/** Validate and brand an ISO date string. Throws DateError on invalid input (e.g. 2025-02-29). */
export function isoDate(value: string): IsoDate {
  if (!isIsoDate(value)) throw new DateError(`Not a valid ISO date: "${value}"`);
  return value;
}

function partsOf(date: IsoDate): Ymd {
  const parts = splitIso(date);
  if (!parts) throw new DateError(`Not a valid ISO date: "${date}"`);
  return parts;
}

function fromParts({ year, month, day }: Ymd): IsoDate {
  const yyyy = String(year).padStart(4, '0');
  const mm = String(month).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  return isoDate(`${yyyy}-${mm}-${dd}`);
}

export function makeDate(year: number, month: number, day: number): IsoDate {
  return fromParts({ year, month, day });
}

/** Days since 1970-01-01 (Howard Hinnant's days_from_civil). */
export function toDayNumber(date: IsoDate): number {
  const { year, month, day } = partsOf(date);
  const y = month <= 2 ? year - 1 : year;
  const era = Math.floor(y / 400);
  const yoe = y - era * 400;
  const mp = (month + 9) % 12;
  const doy = Math.floor((153 * mp + 2) / 5) + day - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}

/** Inverse of toDayNumber (Howard Hinnant's civil_from_days). */
export function fromDayNumber(dayNumber: number): IsoDate {
  if (!Number.isSafeInteger(dayNumber)) throw new DateError('Day number must be an integer');
  const z = dayNumber + 719468;
  const era = Math.floor(z / 146097);
  const doe = z - era * 146097;
  const yoe = Math.floor(
    (doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365,
  );
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const day = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const month = mp < 10 ? mp + 3 : mp - 9;
  const year = yoe + era * 400 + (month <= 2 ? 1 : 0);
  return fromParts({ year, month, day });
}

export function addDays(date: IsoDate, days: number): IsoDate {
  return fromDayNumber(toDayNumber(date) + days);
}

/** Negative if a < b, 0 if equal, positive if a > b. ISO strings compare lexicographically. */
export function compareDates(a: IsoDate, b: IsoDate): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function minDate(a: IsoDate, b: IsoDate): IsoDate {
  return a <= b ? a : b;
}

export function maxDate(a: IsoDate, b: IsoDate): IsoDate {
  return a >= b ? a : b;
}

export function interval(start: IsoDate, end: IsoDate): DateInterval {
  if (end < start) throw new DateError(`Interval end ${end} is before start ${start}`);
  return { start, end };
}

/** Number of days in a closed interval, counting both start and end day. */
export function daysInclusive(range: DateInterval): number {
  if (range.end < range.start) {
    throw new DateError(`Interval end ${range.end} is before start ${range.start}`);
  }
  return toDayNumber(range.end) - toDayNumber(range.start) + 1;
}

export function containsDate(range: DateInterval, date: IsoDate): boolean {
  return range.start <= date && date <= range.end;
}

/** Intersection of two closed intervals, or null if they share no day. */
export function overlap(a: DateInterval, b: DateInterval): DateInterval | null {
  const start = maxDate(a.start, b.start);
  const end = minDate(a.end, b.end);
  return start <= end ? { start, end } : null;
}

export function overlapDays(a: DateInterval, b: DateInterval): number {
  const common = overlap(a, b);
  return common ? daysInclusive(common) : 0;
}

export function endOfMonth(date: IsoDate): IsoDate {
  const { year, month } = partsOf(date);
  return fromParts({ year, month, day: daysInMonth(year, month) });
}

function shiftMonth(year: number, month: number, months: number): { year: number; month: number } {
  const index = year * 12 + (month - 1) + months;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
}

/** Add calendar months; if the target day does not exist, clamp to the end of that month. */
export function addMonthsClamped(date: IsoDate, months: number): IsoDate {
  const { year, month, day } = partsOf(date);
  const target = shiftMonth(year, month, months);
  return fromParts({ ...target, day: Math.min(day, daysInMonth(target.year, target.month)) });
}

/**
 * Last day of a period of `months` months that begins on (and includes) `start`.
 * Follows the counting rule of §§ 187 Abs. 2, 188 Abs. 2–3 BGB (see LR-14): the period ends with the
 * day before the day that corresponds to the start day in the final month; if that corresponding day
 * does not exist, it ends on the last day of that month.
 * Examples: 2025-01-01 + 12 → 2025-12-31; 2025-07-15 + 12 → 2026-07-14; 2024-02-29 + 12 → 2025-02-28.
 */
export function lastDayOfMonthPeriod(start: IsoDate, months: number): IsoDate {
  if (!Number.isInteger(months) || months < 1)
    throw new DateError('months must be a positive integer');
  const { year, month, day } = partsOf(start);
  const target = shiftMonth(year, month, months);
  if (day > daysInMonth(target.year, target.month)) {
    return fromParts({ ...target, day: daysInMonth(target.year, target.month) });
  }
  return addDays(fromParts({ ...target, day }), -1);
}

/** True if the closed interval is longer than `months` calendar months (see LR-02, LR-14). */
export function isLongerThanMonths(range: DateInterval, months: number): boolean {
  return range.end > lastDayOfMonthPeriod(range.start, months);
}

/** All calendar years touched by the interval, e.g. 2024-07-01..2025-06-30 → [2024, 2025]. */
export function yearsTouched(range: DateInterval): number[] {
  const first = partsOf(range.start).year;
  const last = partsOf(range.end).year;
  const years: number[] = [];
  for (let y = first; y <= last; y++) years.push(y);
  return years;
}

/** Format for German UI/PDF: 2025-03-07 → "07.03.2025". */
export function formatGermanDate(date: IsoDate): string {
  const { year, month, day } = partsOf(date);
  return `${String(day).padStart(2, '0')}.${String(month).padStart(2, '0')}.${String(year).padStart(4, '0')}`;
}

/** Parse German "TT.MM.JJJJ" (also "T.M.JJJJ") into an IsoDate, or null if invalid. */
export function parseGermanDate(input: string): IsoDate | null {
  const match = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(input.trim());
  if (!match) return null;
  const candidate = `${match[3] ?? ''}-${(match[2] ?? '').padStart(2, '0')}-${(match[1] ?? '').padStart(2, '0')}`;
  return isIsoDate(candidate) ? candidate : null;
}
