import { listLeaveApplications } from "@/lib/attendance/leave-approvals";
import { isApprovedLeaveStatus } from "@/lib/attendance/leave-status";
import {
  applicationDateIso,
  isOnLeaveVisibleAt,
  listActiveEmployeesForLeaveTracking,
} from "@/lib/attendance/on-leave";
import { getAttendanceRepository } from "@/lib/attendance/repository";
import { formatIsoDate, normalizeSheetDate } from "@/lib/attendance/time";
import {
  getLeaveHolidayDates,
  hasPunchIn,
  isCoveredWithoutPunch,
  listUnapprovedAbsenceEmployees,
} from "@/lib/attendance/unapproved-absence";
import { isWeekendIso } from "@/lib/dashboard/day-status";
import type { AttendanceRow } from "@/lib/google/attendance-sheets";

export type WeekDaySummary = {
  date: string;
  /** Weekends and office-closed holidays have no attendance to report. */
  nonWorking: "weekend" | "holiday" | null;
  /** True for working days that have started (today or earlier). */
  evaluated: boolean;
  present: number;
  onLeave: number;
  absent: number;
};

export type WeekSummary = {
  days: WeekDaySummary[];
  /** Same head-count the Who's Out card uses (active, punch-capable employees). */
  totalEmployees: number;
};

type DayState = "leave" | "present" | "covered" | "absent" | null;

const CACHE_TTL_MS = 60_000;
const cache = new Map<string, { expiresAt: number; value: WeekSummary }>();
const inflight = new Map<string, Promise<WeekSummary>>();

async function mapLimit<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await fn(items[index]!);
    }
  });
  await Promise.all(workers);
  return results;
}

function monthsOf(dates: string[]): Array<{ year: number; month: number }> {
  const seen = new Set<string>();
  const months: Array<{ year: number; month: number }> = [];
  for (const iso of dates) {
    const [year, month] = iso.split("-").map(Number);
    const key = `${year}-${month}`;
    if (seen.has(key)) continue;
    seen.add(key);
    months.push({ year: year!, month: month! - 1 });
  }
  return months;
}

async function loadWeekSummary(dates: string[], now: Date): Promise<WeekSummary> {
  const todayIso = formatIsoDate(now);
  const [employees, leaveHolidays] = await Promise.all([
    listActiveEmployeesForLeaveTracking(),
    getLeaveHolidayDates(),
  ]);
  const months = monthsOf(dates);
  const repo = getAttendanceRepository();

  // One pass over each employee: leave applications + attendance for the whole week.
  const perEmployee = await mapLimit(employees, 6, async (employee) => {
    const ref = {
      employeeId: employee.employeeId,
      spreadsheetId: employee.attendanceSpreadsheetId,
    };
    const states = new Map<string, DayState>();

    try {
      const [applications, ...monthRows] = await Promise.all([
        listLeaveApplications({
          employeeId: employee.employeeId,
          employeeName: employee.employeeName,
          attendanceSpreadsheetId: employee.attendanceSpreadsheetId,
        }),
        ...months.map((m) => repo.getMonthAttendance(ref, m.year, m.month)),
      ]);

      const attendanceByDate = new Map<string, AttendanceRow>();
      for (const rows of monthRows) {
        for (const row of rows) {
          const iso = normalizeSheetDate(row.date);
          if (iso) attendanceByDate.set(iso, row);
        }
      }

      for (const date of dates) {
        const dayLeaves = applications.filter(
          (application) => applicationDateIso(application) === date,
        );
        // Approved leave, including leave whose cancellation is still awaiting HR review
        // (exactly what the Who's Out card lists).
        const accepted = dayLeaves.filter((leave) => isApprovedLeaveStatus(leave.status));
        // Same rule as the Who's Out card: on today, half-day leave only counts in its half.
        const onLeave =
          date === todayIso
            ? accepted.some((leave) => isOnLeaveVisibleAt(leave.duration, now))
            : accepted.length > 0;

        if (onLeave) {
          states.set(date, "leave");
          continue;
        }
        if (date > todayIso) {
          states.set(date, null);
          continue;
        }

        const attendance = attendanceByDate.get(date) ?? null;
        if (hasPunchIn(attendance)) {
          states.set(date, "present");
        } else if (
          dayLeaves.some((leave) => isApprovedLeaveStatus(leave.status)) ||
          isCoveredWithoutPunch(attendance)
        ) {
          states.set(date, "covered");
        } else {
          states.set(date, "absent");
        }
      }
    } catch (error) {
      console.error(`Week summary: skipped employee row ${employee.employeeSheetRow}`, error);
    }
    return states;
  });

  // Exactly what the "No punch-in" tile shows for today (same function, same cut-off time).
  const todayAbsent = dates.includes(todayIso)
    ? (await listUnapprovedAbsenceEmployees(todayIso)).length
    : 0;

  const days: WeekDaySummary[] = dates.map((date) => {
    const nonWorking = isWeekendIso(date) ? "weekend" : leaveHolidays.has(date) ? "holiday" : null;
    const future = date > todayIso;
    const evaluated = !nonWorking && !future;
    const count = (state: DayState) =>
      perEmployee.filter((states) => states.get(date) === state).length;

    return {
      date,
      nonWorking,
      evaluated,
      present: evaluated ? count("present") : 0,
      onLeave: count("leave"),
      absent: !evaluated ? 0 : date === todayIso ? todayAbsent : count("absent"),
    };
  });

  return { days, totalEmployees: employees.length };
}

export async function getWeekAttendanceSummary(
  dates: string[],
  now: Date = new Date(),
): Promise<WeekSummary> {
  const key = dates.join(",");
  const cached = cache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.value;

  const pending = inflight.get(key);
  if (pending) return pending;

  const request = loadWeekSummary(dates, now)
    .then((value) => {
      cache.set(key, { expiresAt: Date.now() + CACHE_TTL_MS, value });
      return value;
    })
    .finally(() => {
      inflight.delete(key);
    });

  inflight.set(key, request);
  return request;
}

export function invalidateWeekSummaryCache(): void {
  cache.clear();
  inflight.clear();
}
