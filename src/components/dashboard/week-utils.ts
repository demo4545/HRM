import { formatIsoDate } from "@/lib/attendance/time";
import type { CompanyHoliday } from "@/lib/company-holidays";

export type WeekDay = {
  iso: string;
  label: string;
  isToday: boolean;
  isFuture: boolean;
  /** Saturday or Sunday. */
  isWeekend: boolean;
};

const DAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const DAY_MS = 24 * 60 * 60 * 1000;

function isoToUtc(iso: string): number {
  const [year, month, day] = iso.split("-").map(Number);
  return Date.UTC(year, month - 1, day);
}

/** True for Saturday or Sunday (ISO date, no time-zone shifts). */
export function isWeekendIso(iso: string): boolean {
  const dayOfWeek = new Date(isoToUtc(iso)).getUTCDay();
  return dayOfWeek === 0 || dayOfWeek === 6;
}

/** Company holiday on which the office is closed, if any ("leave" type holidays). */
export function findClosedHoliday(
  iso: string,
  holidays: CompanyHoliday[],
): CompanyHoliday | undefined {
  return holidays.find((holiday) => holiday.type === "leave" && holiday.date === iso);
}

/** Monday-first days of the week that contains `anchorIso` (defaults to today). */
export function getWeekDays(dayCount: number, anchorIso?: string): WeekDay[] {
  const todayIso = formatIsoDate();
  const anchor = isoToUtc(anchorIso || todayIso);
  const mondayOffset = (new Date(anchor).getUTCDay() + 6) % 7;
  const monday = anchor - mondayOffset * DAY_MS;

  return Array.from({ length: dayCount }, (_, index) => {
    const iso = new Date(monday + index * DAY_MS).toISOString().slice(0, 10);
    return {
      iso,
      label: DAY_LABELS[index],
      isToday: iso === todayIso,
      isFuture: iso > todayIso,
      isWeekend: isWeekendIso(iso),
    };
  });
}

/** Monday-first days of the current week, as ISO dates in the app time zone. */
export function getCurrentWeekDays(dayCount: number): WeekDay[] {
  return getWeekDays(dayCount);
}

/** "9 – 15 Dec" or "29 Dec – 4 Jan" for a week's first and last day. */
export function formatWeekRange(days: WeekDay[]): string {
  if (days.length === 0) return "";
  const first = new Date(isoToUtc(days[0].iso));
  const last = new Date(isoToUtc(days[days.length - 1].iso));
  const format = (date: Date, withMonth: boolean) =>
    new Intl.DateTimeFormat("en-GB", {
      day: "numeric",
      ...(withMonth ? { month: "short" } : {}),
      timeZone: "UTC",
    }).format(date);

  const sameMonth = first.getUTCMonth() === last.getUTCMonth();
  return `${format(first, !sameMonth)} – ${format(last, true)}`;
}

/** Distinct { year, month (0-based) } pairs covered by the given days. */
export function monthsCovered(days: WeekDay[]): Array<{ year: number; month: number }> {
  const seen = new Set<string>();
  const result: Array<{ year: number; month: number }> = [];
  for (const day of days) {
    const [year, month] = day.iso.split("-").map(Number);
    const key = `${year}-${month}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push({ year, month: month - 1 });
  }
  return result;
}
