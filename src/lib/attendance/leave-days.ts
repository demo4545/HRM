/**
 * Which days of a leave request actually use leave?
 *
 * Saturdays and Sundays are not working days, so a request such as Fri 1 Jan to Tue 5 Jan
 * is 3 leave days (Fri, Mon, Tue), not 5. Used by the leave API (the rule that counts)
 * and by the Leave Desk (so the number shown before submitting is the same).
 *
 * All maths is done in UTC on YYYY-MM-DD dates, so the result never depends on the time zone.
 */

const DAY_MS = 86_400_000;
const ISO_PREFIX = /^(\d{4})-(\d{2})-(\d{2})/;

function utcMidnightMs(iso: string): number | null {
  const match = ISO_PREFIX.exec(iso.trim());
  if (!match) return null;
  const ms = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Number.isNaN(ms) ? null : ms;
}

function isWeekendMs(ms: number): boolean {
  const day = new Date(ms).getUTCDay();
  return day === 0 || day === 6;
}

export type LeaveDaySummary = {
  /** Every calendar day from the first to the last date. */
  totalDays: number;
  /** Mon–Fri days: these are the ones that use leave. */
  workingDays: number;
  /** Saturdays and Sundays inside the range: not counted. */
  weekendDays: number;
};

export function summarizeLeaveRange(fromIso: string, toIso: string): LeaveDaySummary {
  const start = utcMidnightMs(fromIso);
  const end = utcMidnightMs(toIso);
  if (start == null || end == null || end < start) {
    return { totalDays: 0, workingDays: 0, weekendDays: 0 };
  }

  let workingDays = 0;
  let weekendDays = 0;
  for (let ms = start; ms <= end; ms += DAY_MS) {
    if (isWeekendMs(ms)) weekendDays += 1;
    else workingDays += 1;
  }
  return { totalDays: workingDays + weekendDays, workingDays, weekendDays };
}

/**
 * The dates of a leave request that use leave (Mon–Fri), in the same Date form the leave
 * API already uses. `weekendDays` is how many Saturdays and Sundays were left out.
 */
export function splitLeaveDates(
  start: Date,
  end: Date,
): { workingDates: Date[]; weekendDays: number } {
  const workingDates: Date[] = [];
  let weekendDays = 0;
  const current = new Date(start);

  while (current <= end) {
    const day = current.getUTCDay();
    if (day === 0 || day === 6) weekendDays += 1;
    else workingDates.push(new Date(current));
    current.setUTCDate(current.getUTCDate() + 1);
  }

  return { workingDates, weekendDays };
}
