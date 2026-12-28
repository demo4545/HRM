import { roleCanPunchInOut } from "@/lib/attendance/absence-gate";
import { getAttendanceSpreadsheetIdFromRow } from "@/lib/attendance/employee";
import { listLeaveApplications, type LeaveApplication } from "@/lib/attendance/leave-approvals";
import { parseLeaveDisplayDate } from "@/lib/attendance/leave-range-display";
import { LEAVE_STATUS } from "@/lib/attendance/leave-status";
import { formatIsoDate, getAppZonedParts } from "@/lib/attendance/time";
import { getEmployeeIdFromRow, isEmployeeStatusActive, sheetRowToForm } from "@/lib/employee";
import { listAllEmployeeRows } from "@/lib/employees/repository";
import { isFirebaseDailyStorage } from "@/lib/storage/backend";
import type { UserRole } from "@/types/auth";

/** Midday split between first-half (AM) and second-half (PM) leave — matches punch gate. */
export const HALF_DAY_LEAVE_SPLIT_HOUR = 14;

export type OnLeaveEmployee = {
  id: string;
  employeeSheetRow: number;
  employeeId: string;
  employeeName: string;
  leaveType: string;
  duration: string;
  reason: string;
  date: string;
};

export type OnLeaveDashboardData = {
  employees: OnLeaveEmployee[];
  totalEmployees: number;
};

type CachedOnLeave = {
  expiresAt: number;
  value: OnLeaveDashboardData;
};

const CACHE_TTL_MS = 60_000;
const INCOMPLETE_CACHE_TTL_MS = 3_000;
const onLeaveCache = new Map<string, CachedOnLeave>();
const onLeaveRequests = new Map<string, Promise<LoadedOnLeave>>();

export function invalidateOnLeaveCache(dateIso?: string): void {
  if (dateIso) {
    onLeaveCache.delete(dateIso);
    onLeaveRequests.delete(dateIso);
    return;
  }
  onLeaveCache.clear();
  onLeaveRequests.clear();
}

async function listActiveEmployeesForLeaveTracking() {
  const records = await listAllEmployeeRows();

  return records.flatMap((record) => {
    const form = sheetRowToForm(record.headers, record.row);
    if (!isEmployeeStatusActive(form.status)) return [];

    const role = form.role.trim().toLowerCase();
    if (!roleCanPunchInOut(role as UserRole)) return [];

    const attendanceSpreadsheetId = getAttendanceSpreadsheetIdFromRow(record.headers, record.row);
    const employeeId = getEmployeeIdFromRow(record.headers, record.row, record.sheetRow);

    // Leave bucket is Firebase-keyed by employeeId when daily storage is on.
    if (!employeeId) return [];
    if (!attendanceSpreadsheetId && !isFirebaseDailyStorage()) return [];

    return [
      {
        employeeSheetRow: record.sheetRow,
        employeeId,
        employeeName: form.name.trim() || "Employee",
        attendanceSpreadsheetId: attendanceSpreadsheetId || "",
      },
    ];
  });
}

function applicationDateIso(application: LeaveApplication): string {
  const parsed = parseLeaveDisplayDate(application.date);
  return parsed ? formatIsoDate(parsed) : "";
}

function isHalfAmDuration(duration: string): boolean {
  const normalized = duration.trim().toLowerCase();
  return normalized.includes("half") && normalized.includes("am");
}

function isHalfPmDuration(duration: string): boolean {
  const normalized = duration.trim().toLowerCase();
  return normalized.includes("half") && normalized.includes("pm");
}

/**
 * Half-day leave only counts as "on leave" during that half of the day.
 * Full-day (and ambiguous) leave stays visible for the whole date.
 */
export function isOnLeaveVisibleAt(duration: string, now: Date = new Date()): boolean {
  const isHalfAm = isHalfAmDuration(duration);
  const isHalfPm = isHalfPmDuration(duration);
  if (!isHalfAm && !isHalfPm) return true;

  const { hour, minute } = getAppZonedParts(now);
  const minutes = hour * 60 + minute;
  const split = HALF_DAY_LEAVE_SPLIT_HOUR * 60;

  if (isHalfAm) return minutes < split;
  return minutes >= split;
}

type LoadedOnLeave = { value: OnLeaveDashboardData; complete: boolean };

async function loadEmployeesOnLeave(dateIso: string): Promise<LoadedOnLeave> {
  const employees = await listActiveEmployeesForLeaveTracking();

  const results = await Promise.allSettled(
    employees.map(async (employee) => {
      const applications = await listLeaveApplications({
        employeeId: employee.employeeId,
        employeeName: employee.employeeName,
        attendanceSpreadsheetId: employee.attendanceSpreadsheetId,
        statusFilter: LEAVE_STATUS.ACCEPTED,
      });

      return applications
        .filter((application) => applicationDateIso(application) === dateIso)
        .map((application): OnLeaveEmployee => ({
          id: `${employee.employeeSheetRow}:${dateIso}`,
          employeeSheetRow: employee.employeeSheetRow,
          employeeId: employee.employeeId,
          employeeName: employee.employeeName,
          leaveType: application.leaveType,
          duration: application.duration,
          reason: application.reason,
          date: application.date,
        }));
    }),
  );

  const uniqueEmployees = new Map<number, OnLeaveEmployee>();
  let failedReads = 0;
  for (const result of results) {
    if (result.status !== "fulfilled") {
      failedReads += 1;
      console.error("Who's Out: could not read an employee's leave records:", result.reason);
      continue;
    }
    for (const employee of result.value) {
      if (!uniqueEmployees.has(employee.employeeSheetRow)) {
        uniqueEmployees.set(employee.employeeSheetRow, employee);
      }
    }
  }

  return {
    value: {
      employees: [...uniqueEmployees.values()].sort((a, b) =>
        a.employeeName.localeCompare(b.employeeName),
      ),
      totalEmployees: employees.length,
    },
    // A failed read (for example a Google Sheets rate limit) must not hide someone's leave for a
    // whole minute, so incomplete results are only cached very briefly.
    complete: failedReads === 0,
  };
}

/**
 * Everyone with approved leave on `dateIso`. The list is the same for every role: all of
 * today's leave is shown (half-day leave carries its First half / Second half label), so an
 * employee sees exactly what HR sees. The `now` argument is kept for backwards compatibility.
 */
export async function listEmployeesOnLeave(
  dateIso: string,
  now: Date = new Date(),
): Promise<OnLeaveDashboardData> {
  void now;

  const cached = onLeaveCache.get(dateIso);
  if (cached && cached.expiresAt > Date.now()) return cached.value;

  const pending = onLeaveRequests.get(dateIso);
  if (pending) return (await pending).value;

  const request = loadEmployeesOnLeave(dateIso)
    .then((loaded) => {
      onLeaveCache.set(dateIso, {
        expiresAt: Date.now() + (loaded.complete ? CACHE_TTL_MS : INCOMPLETE_CACHE_TTL_MS),
        value: loaded.value,
      });
      return loaded;
    })
    .finally(() => {
      onLeaveRequests.delete(dateIso);
    });

  onLeaveRequests.set(dateIso, request);
  return (await request).value;
}

export { applicationDateIso, listActiveEmployeesForLeaveTracking };
