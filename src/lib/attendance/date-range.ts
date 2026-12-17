/**
 * Date-range helpers for the attendance history filter.
 * Everything works on ISO calendar dates (YYYY-MM-DD) and UTC arithmetic, so results never
 * shift with the viewer's time zone or daylight-saving changes.
 */

/** Longest range the filter allows (each month in the range is one request per employee set). */
export const MAX_RANGE_DAYS = 366;

export type DateRange = { start: string; end: string };

const SHORT_DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
const SHORT_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;
export const FULL_MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})/;

export function parseIsoDate(iso: string): { year: number; month: number; day: number } | null {
  const match = ISO_DATE.exec(iso.trim());
  if (!match) return null;
  return { year: Number(match[1]), month: Number(match[2]) - 1, day: Number(match[3]) };
}

/** Days since epoch for a calendar date (month is 0-based). */
function dayNumber(year: number, month: number, day: number): number {
  return Math.floor(Date.UTC(year, month, day) / 86_400_000);
}

function fromDayNumber(value: number): Date {
  return new Date(value * 86_400_000);
}

export function toIsoDate(year: number, month: number, day: number): string {
  return fromDayNumber(dayNumber(year, month, day))
    .toISOString()
    .slice(0, 10);
}

export function isoToDayNumber(iso: string): number | null {
  const parts = parseIsoDate(iso);
  return parts ? dayNumber(parts.year, parts.month, parts.day) : null;
}

export function addDaysIso(iso: string, days: number): string {
  const value = isoToDayNumber(iso);
  if (value == null) return iso;
  return fromDayNumber(value + days)
    .toISOString()
    .slice(0, 10);
}

/** Number of calendar days from start to end, both included. */
export function daysInRange(start: string, end: string): number {
  const a = isoToDayNumber(start);
  const b = isoToDayNumber(end);
  if (a == null || b == null) return 0;
  return Math.abs(b - a) + 1;
}

/** 0 = Sunday … 6 = Saturday. */
export function weekdayOf(iso: string): number {
  const value = isoToDayNumber(iso);
  return value == null ? 1 : fromDayNumber(value).getUTCDay();
}

export function isWeekendIso(iso: string): boolean {
  const weekday = weekdayOf(iso);
  return weekday === 0 || weekday === 6;
}

export function monthStartIso(year: number, month: number): string {
  return toIsoDate(year, month, 1);
}

export function monthEndIso(year: number, month: number): string {
  return toIsoDate(year, month + 1, 0);
}

/** The whole calendar month that contains `todayIso`. */
export function defaultMonthRange(todayIso: string): DateRange {
  const parts = parseIsoDate(todayIso);
  if (!parts) return { start: todayIso, end: todayIso };
  return {
    start: monthStartIso(parts.year, parts.month),
    end: monthEndIso(parts.year, parts.month),
  };
}

export function isWholeMonth(range: DateRange): boolean {
  const start = parseIsoDate(range.start);
  const end = parseIsoDate(range.end);
  if (!start || !end) return false;
  return (
    start.day === 1 &&
    start.year === end.year &&
    start.month === end.month &&
    range.end === monthEndIso(end.year, end.month)
  );
}

export function sameRange(a: DateRange, b: DateRange): boolean {
  return a.start === b.start && a.end === b.end;
}

/** Every { year, month (0-based) } the range touches, oldest first. */
export function monthsInRange(range: DateRange): Array<{ year: number; month: number }> {
  const start = parseIsoDate(range.start);
  const end = parseIsoDate(range.end);
  if (!start || !end) return [];

  const months: Array<{ year: number; month: number }> = [];
  let year = start.year;
  let month = start.month;
  while (year < end.year || (year === end.year && month <= end.month)) {
    months.push({ year, month });
    month += 1;
    if (month > 11) {
      month = 0;
      year += 1;
    }
  }
  return months;
}

/** "Fri, 11 Dec" */
export function formatDayShort(iso: string): string {
  const parts = parseIsoDate(iso);
  if (!parts) return iso;
  return `${SHORT_DAYS[weekdayOf(iso)]}, ${parts.day} ${SHORT_MONTHS[parts.month]}`;
}

/**
 * "December 2026" · "Fri, 11 Dec 2026" · "1 – 15 Dec 2026" · "28 Nov – 5 Dec 2026"
 * · "28 Dec 2025 – 5 Jan 2026"
 */
export function formatRangeLabel(range: DateRange): string {
  const start = parseIsoDate(range.start);
  const end = parseIsoDate(range.end);
  if (!start || !end) return "Select dates";

  if (isWholeMonth(range)) return `${FULL_MONTH_NAMES[start.month]} ${start.year}`;
  if (range.start === range.end) return `${formatDayShort(range.start)} ${start.year}`;
  if (start.year === end.year && start.month === end.month) {
    return `${start.day} – ${end.day} ${SHORT_MONTHS[end.month]} ${end.year}`;
  }
  if (start.year === end.year) {
    return `${start.day} ${SHORT_MONTHS[start.month]} – ${end.day} ${SHORT_MONTHS[end.month]} ${end.year}`;
  }
  return `${start.day} ${SHORT_MONTHS[start.month]} ${start.year} – ${end.day} ${SHORT_MONTHS[end.month]} ${end.year}`;
}

/** File-name friendly label: 2026-12 · 2026-12-11 · 2026-12-01_to_2026-12-15 */
export function formatRangeFilePart(range: DateRange): string {
  if (isWholeMonth(range)) return range.start.slice(0, 7);
  if (range.start === range.end) return range.start;
  return `${range.start}_to_${range.end}`;
}
