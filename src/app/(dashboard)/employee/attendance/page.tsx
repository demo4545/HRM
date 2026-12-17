"use client";

import { readResponseJson } from "@/lib/api/read-response-json";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { AttendanceHistoryView } from "@/components/attendance/attendance-history-view";
import { ConfirmationDialog } from "@/components/ui/confirmation-dialog";
import { useAuth } from "@/contexts/auth-provider";
import { useNotifications } from "@/contexts/notifications-provider";
import {
  ALL_EMPLOYEES_SHEET_ROW,
  fetchAllAttendanceHistory,
  fetchAttendanceHistory,
  importAttendanceCsv,
  saveHrAttendance,
  submitOvertimeRequest,
  type AttendanceHistoryRow,
} from "@/lib/attendance/client";
import { localTodayIso } from "@/lib/attendance/manual-entry";
import { ATTENDANCE_HISTORY_START_YEAR } from "@/lib/attendance/period-options";
import {
  defaultMonthRange,
  formatRangeFilePart,
  isWeekendIso,
  monthsInRange,
  type DateRange,
} from "@/lib/attendance/date-range";
import { toUserFacingActionError, toUserFacingFetchError } from "@/lib/api/user-facing-error";
import type { HrAttendanceFormValues } from "@/components/attendance/hr-attendance-form";
import { ROLES } from "@/app/consts/common";
import { canManageEmployees } from "@/lib/auth/roles";
import { parseEmployeeListApiResponse } from "@/lib/employee/list";
import type { Employee } from "@/types/employee";

function safeFilePart(value: string): string {
  return value
    .trim()
    .replace(/\s+/g, "-")
    .replace(/[^a-zA-Z0-9-_]/g, "")
    .toLowerCase();
}

function exportCsv(
  rows: AttendanceHistoryRow[],
  options?: {
    employeeName?: string;
    employeeId?: string;
    range?: DateRange;
    allEmployees?: boolean;
  },
) {
  const allEmployees = Boolean(options?.allEmployees);
  const headers = [
    ...(allEmployees ? ["Employee", "Employee ID"] : []),
    "Date",
    "Work Mode",
    "Punch In",
    "Punch Out",
    "Break Time",
    "Working Hours",
    "Overtime",
    "Status",
    "Early Leave Reason",
    "Daily Update",
  ];
  const lines = [
    headers.join(","),
    ...rows.map((r) =>
      [
        ...(allEmployees ? [r.employeeName ?? "", r.employeeId ?? ""] : []),
        r.date,
        r.workMode ?? "",
        r.punchIn,
        r.punchOut,
        r.breakTime,
        r.workingHours,
        r.overtime,
        r.status,
        r.earlyLeaveReason ?? "",
        r.dailyUpdate ?? "",
      ]
        .map((v) => `"${String(v).replace(/"/g, '""')}"`)
        .join(","),
    ),
  ];
  const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  const employeePart = allEmployees
    ? "all-employees"
    : options?.employeeName
      ? safeFilePart(options.employeeName)
      : "employee";
  const employeeIdPart = options?.employeeId ? safeFilePart(options.employeeId) : "";
  const monthPart = options?.range ? formatRangeFilePart(options.range) : "all-dates";
  const parts = ["attendance", employeePart, employeeIdPart, monthPart].filter(Boolean);
  a.download = `${parts.join("-")}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * Rows for every month the range touches (one request per month, in parallel), trimmed to the
 * selected dates. Saturdays and Sundays are left out and counted so the page can say so.
 */
async function fetchRangeRows(
  range: DateRange,
  target: { all: boolean; sheetRow: number | null },
): Promise<{ rows: AttendanceHistoryRow[]; skippedEmployees: number; weekendHidden: number }> {
  if (!target.all && target.sheetRow == null) {
    return { rows: [], skippedEmployees: 0, weekendHidden: 0 };
  }

  const months = monthsInRange(range);
  const results = await Promise.all(
    months.map(async ({ year, month }) => {
      if (target.all) return fetchAllAttendanceHistory(year, month);
      return {
        rows: await fetchAttendanceHistory(year, month, target.sheetRow as number),
        skippedEmployees: 0,
      };
    }),
  );

  const seen = new Set<string>();
  const rows: AttendanceHistoryRow[] = [];
  let weekendHidden = 0;
  for (const result of results) {
    for (const row of result.rows) {
      const date = row.date.slice(0, 10);
      if (date < range.start || date > range.end) continue;
      if (seen.has(row.id)) continue;
      seen.add(row.id);
      if (isWeekendIso(date)) {
        weekendHidden += 1;
        continue;
      }
      rows.push(row);
    }
  }

  return {
    rows,
    skippedEmployees: results.reduce((total, result) => total + result.skippedEmployees, 0),
    weekendHidden,
  };
}

export default function AttendanceHistoryPage() {
  const { user } = useAuth();
  const { pushToast } = useNotifications();
  const isHr = user ? canManageEmployees(user.role) : false;
  const fileInputRef = useRef<HTMLInputElement>(null);

  const todayIso = localTodayIso();
  const defaultRange = useMemo(() => defaultMonthRange(todayIso), [todayIso]);
  const minDate = `${ATTENDANCE_HISTORY_START_YEAR}-01-01`;

  const [employees, setEmployees] = useState<Employee[]>([]);
  const [selectedSheetRow, setSelectedSheetRow] = useState<number | null>(user?.sheetRow ?? null);
  const [range, setRange] = useState<DateRange>(() => defaultMonthRange(localTodayIso()));
  const [rows, setRows] = useState<AttendanceHistoryRow[]>([]);
  const [weekendHidden, setWeekendHidden] = useState(0);
  const [loading, setLoading] = useState(true);
  const [importing, setImporting] = useState(false);
  const [requestingOvertimeId, setRequestingOvertimeId] = useState<string | null>(null);
  const [pendingOvertimeRow, setPendingOvertimeRow] = useState<AttendanceHistoryRow | null>(null);
  const [overtimeNote, setOvertimeNote] = useState("");
  const [hrFormMode, setHrFormMode] = useState<"closed" | "add" | "edit">("closed");
  const [hrFormRow, setHrFormRow] = useState<AttendanceHistoryRow | null>(null);
  const [savingHrAttendance, setSavingHrAttendance] = useState(false);

  const isAllEmployees = isHr && selectedSheetRow === ALL_EMPLOYEES_SHEET_ROW;
  const targetSheetRow = isAllEmployees
    ? null
    : isHr
      ? (selectedSheetRow ?? user?.sheetRow ?? null)
      : (user?.sheetRow ?? null);

  useEffect(() => {
    if (!isHr) return;
    void fetch("/api/employee?pageSize=200", { credentials: "include" })
      .then(async (res) =>
        readResponseJson<{
          success?: boolean;
          message?: string;
          data?: string[][];
          sheetRows?: number[];
        }>(res, "fetch"),
      )
      .then((data) => {
        const list = parseEmployeeListApiResponse(data).filter(
          (row) => row.role.trim().toLowerCase() !== ROLES.SUPER_ADMIN,
        );
        setEmployees(list);
        setSelectedSheetRow((prev) => {
          if (prev === ALL_EMPLOYEES_SHEET_ROW) return prev;
          if (prev != null && list.some((row) => Number(row.sheetRow) === prev)) return prev;
          const first = list[0];
          return first ? Number(first.sheetRow) : null;
        });
      })
      .catch(() => {});
  }, [isHr]);

  const loadHistory = useCallback(async () => {
    if (!isAllEmployees && targetSheetRow == null) return;
    setLoading(true);
    try {
      const data = await fetchRangeRows(range, { all: isAllEmployees, sheetRow: targetSheetRow });
      setRows(data.rows);
      setWeekendHidden(data.weekendHidden);
    } catch (err) {
      pushToast({
        title: "Couldn’t load attendance",
        body: toUserFacingFetchError(err),
        variant: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [range, targetSheetRow, isAllEmployees, pushToast]);

  useEffect(() => {
    if (!isAllEmployees && targetSheetRow == null) return;

    let cancelled = false;
    void (async () => {
      setLoading(true);
      try {
        const data = await fetchRangeRows(range, {
          all: isAllEmployees,
          sheetRow: targetSheetRow,
        });
        if (!cancelled) {
          setRows(data.rows);
          setWeekendHidden(data.weekendHidden);
          if (data.skippedEmployees > 0) {
            pushToast({
              title: "Some employees were skipped",
              body: `Attendance couldn’t be loaded for ${data.skippedEmployees} employee${data.skippedEmployees === 1 ? "" : "s"}.`,
              variant: "error",
            });
          }
        }
      } catch (err) {
        if (!cancelled) {
          pushToast({
            title: "Couldn’t load attendance",
            body: toUserFacingFetchError(err),
            variant: "error",
          });
          setRows([]);
          setWeekendHidden(0);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [range, targetSheetRow, isAllEmployees, pushToast]);

  const selectedEmployee = useMemo(
    () => employees.find((e) => Number(e.sheetRow) === targetSheetRow) ?? null,
    [employees, targetSheetRow],
  );

  async function handleImportFile(file: File) {
    if (targetSheetRow == null) return;
    setImporting(true);
    try {
      const result = await importAttendanceCsv(file, targetSheetRow);
      const extra =
        result.holidaysSkipped > 0
          ? ` (${result.holidaysSkipped} weekend/holiday rows skipped)`
          : "";
      const employeeLabel =
        result.employee?.employeeName ??
        selectedEmployee?.name ??
        (isHr ? `sheet row ${targetSheetRow}` : "your account");
      pushToast({
        title: "Import complete",
        body: `${result.message}${extra} For: ${employeeLabel}.`,
        variant: "success",
      });
      await loadHistory();
    } catch (err) {
      pushToast({
        title: "Import failed",
        body: toUserFacingActionError(err),
        variant: "error",
      });
    } finally {
      setImporting(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  async function handleRequestOvertime(row: AttendanceHistoryRow, comment: string) {
    setRequestingOvertimeId(row.id);
    try {
      await submitOvertimeRequest({
        date: row.date,
        comment,
        ...(isHr && targetSheetRow != null ? { employeeSheetRow: targetSheetRow } : {}),
      });
      pushToast({
        title: "Overtime request submitted",
        body: `Request sent for ${row.date}.`,
        variant: "success",
      });
      setPendingOvertimeRow(null);
      setOvertimeNote("");
      await loadHistory();
    } catch (err) {
      pushToast({
        title: "Overtime request failed",
        body: toUserFacingActionError(err),
        variant: "error",
      });
    } finally {
      setRequestingOvertimeId(null);
    }
  }

  function defaultHrFormDate(): string {
    // Today when it is inside the selected dates, otherwise the first selected day.
    if (todayIso >= range.start && todayIso <= range.end) return todayIso;
    return range.start;
  }

  async function handleSaveHrAttendance(values: HrAttendanceFormValues) {
    if (targetSheetRow == null) {
      pushToast({
        title: "Select an employee",
        body: "Choose an employee before saving attendance.",
        variant: "error",
      });
      return;
    }
    setSavingHrAttendance(true);
    try {
      const result = await saveHrAttendance({
        employeeSheetRow: targetSheetRow,
        date: values.date,
        workMode: values.workMode,
        punchIn: values.punchIn || undefined,
        punchOut: values.punchOut || undefined,
        breakStart: values.breakStart || undefined,
        breakEnd: values.breakEnd || undefined,
      });
      pushToast({
        title: "Attendance saved",
        body: result.message,
        variant: "success",
      });
      setHrFormMode("closed");
      setHrFormRow(null);
      await loadHistory();
    } catch (err) {
      pushToast({
        title: "Couldn’t save attendance",
        body: toUserFacingActionError(err),
        variant: "error",
      });
    } finally {
      setSavingHrAttendance(false);
    }
  }

  return (
    <div className="w-full">
      <input
        ref={fileInputRef}
        type="file"
        accept=".csv,text/csv,text/plain"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void handleImportFile(file);
        }}
      />

      <AttendanceHistoryView
        isHr={isHr}
        employees={employees}
        selectedSheetRow={selectedSheetRow}
        onEmployeeChange={setSelectedSheetRow}
        range={range}
        defaultRange={defaultRange}
        minDate={minDate}
        maxDate={todayIso}
        onRangeChange={setRange}
        weekendHidden={weekendHidden}
        rows={rows}
        loading={loading}
        importing={importing}
        onImportClick={() => fileInputRef.current?.click()}
        onExport={(exportRows) =>
          exportCsv(exportRows, {
            employeeName: selectedEmployee?.name,
            employeeId: selectedEmployee?.employeeId,
            range,
            allEmployees: isAllEmployees,
          })
        }
        canExport={rows.length > 0}
        requestingOvertimeId={requestingOvertimeId}
        onRequestOvertime={(row) => {
          setOvertimeNote("");
          setPendingOvertimeRow(row);
        }}
        hrFormMode={hrFormMode}
        hrFormRow={hrFormRow}
        hrFormDate={defaultHrFormDate()}
        savingHrAttendance={savingHrAttendance}
        onOpenAddAttendance={() => {
          setHrFormRow(null);
          setHrFormMode("add");
        }}
        onOpenEditAttendance={(row) => {
          setHrFormRow(row);
          setHrFormMode("edit");
        }}
        onCloseHrForm={() => {
          setHrFormMode("closed");
          setHrFormRow(null);
        }}
        onSaveHrAttendance={handleSaveHrAttendance}
      />

      <ConfirmationDialog
        open={Boolean(pendingOvertimeRow)}
        title="Request OT approval?"
        description={
          pendingOvertimeRow
            ? `Submit overtime approval for ${pendingOvertimeRow.date}? You can add an optional note for the approver.`
            : ""
        }
        confirmText="Submit request"
        confirmVariant="primary"
        busy={Boolean(requestingOvertimeId)}
        busyText="Requesting…"
        iconContainerClassName="bg-amber-500"
        inputLabel="Optional note for approver"
        inputValue={overtimeNote}
        onInputChange={setOvertimeNote}
        inputPlaceholder="Add a note (optional)"
        onCancel={() => {
          if (requestingOvertimeId) return;
          setPendingOvertimeRow(null);
          setOvertimeNote("");
        }}
        onConfirm={() => {
          if (pendingOvertimeRow) void handleRequestOvertime(pendingOvertimeRow, overtimeNote);
        }}
      />
    </div>
  );
}
