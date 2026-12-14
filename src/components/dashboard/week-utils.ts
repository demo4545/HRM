import { formatIsoDate } from "@/lib/attendance/time";

export type WeekDay = {
  iso: string;
  label: string;
  isToday: boolean;
  isFuture: boolean;
};

const DAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** Monday-first days of the current week, as ISO dates in the app time zone. */
export function getCurrentWeekDays(dayCount: number): WeekDay[] {
  const todayIso = formatIsoDate();
  const [year, month, day] = todayIso.split("-").map(Number);
  const today = new Date(Date.UTC(year, month - 1, day));
  const mondayOffset = (today.getUTCDay() + 6) % 7;
  const monday = Date.UTC(year, month - 1, day - mondayOffset);

  return Array.from({ length: dayCount }, (_, index) => {
    const iso = new Date(monday + index * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    return {
      iso,
      label: DAY_LABELS[index],
      isToday: iso === todayIso,
      isFuture: iso > todayIso,
    };
  });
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
