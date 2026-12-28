import { NextResponse } from "next/server";

import { withActiveSession } from "@/lib/auth/api-guard";
import { roleCanApplyLeave } from "@/lib/attendance/absence-gate";
import { resolveAttendanceEmployee } from "@/lib/attendance/employee";
import {
  formatBirthdayLeaveDate,
  formatBirthdayLeaveDateIso,
} from "@/lib/attendance/leave-bucket-layout";
import {
  addGroupedLeaveDatesToBucket,
  hasLeaveBucketStorage,
  importLeaveBucketCsv,
  readLeaveBucketRows,
  toLeaveBucketStorageRef,
} from "@/lib/attendance/leave-bucket/repository";
import { listLeaveApplications } from "@/lib/attendance/leave-approvals";
import {
  groupLeaveApplicationsForDisplay,
  groupLeaveBucketEntriesForDisplay,
} from "@/lib/attendance/leave-range-display";
import {
  allocateLeaveDates,
  countLeaveBucketUsage,
  getLeavePolicyBalances,
  groupAssignmentsByBucket,
  listLeaveBucketEntries,
  type LeaveBucketType,
} from "@/lib/attendance/leave-policy";
import { splitLeaveDates } from "@/lib/attendance/leave-days";
import { formatIsoDate } from "@/lib/attendance/time";
import { formatIsoDateLabel, formatIsoDateRange } from "@/lib/notifications/format";
import { notifyLeaveSubmitted } from "@/lib/notifications/leave-events";
import { toApiErrorMessage } from "@/lib/api/user-facing-error";

function parseIsoDate(value: string): Date | null {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function normalizeLeaveType(value: unknown): LeaveBucketType {
  const normalized = String(value ?? "")
    .trim()
    .toLowerCase();

  if (normalized === "paid" || normalized === "paid leave") {
    return "paid";
  }

  if (normalized === "casual" || normalized === "casual leave") {
    return "casual";
  }

  if (normalized === "sick" || normalized === "sick leave" || normalized === "sl") {
    return "sick";
  }

  if (normalized === "birthday" || normalized === "birthday leave") {
    return "birthday";
  }

  if (normalized === "unpaid" || normalized === "unpaid leave") {
    return "unpaid";
  }

  return "paid";
}

function normalizeLeaveDuration(value: unknown): "full" | "half_am" | "half_pm" {
  const normalized = String(value ?? "")
    .trim()
    .toLowerCase();

  if (normalized === "half_am") {
    return "half_am";
  }

  if (normalized === "half_pm") {
    return "half_pm";
  }

  return "full";
}

export const POST = withActiveSession(async (req, user) => {
  if (!roleCanApplyLeave(user.role)) {
    return NextResponse.json(
      { success: false, message: "Leave application is not available for your role" },
      { status: 403 },
    );
  }

  try {
    const body = await req.json();
    const employee = await resolveAttendanceEmployee(user);

    if (!hasLeaveBucketStorage(employee)) {
      return NextResponse.json(
        {
          success: false,
          message: "Employee leave storage not found",
        },
        { status: 404 },
      );
    }

    const leaveRef = toLeaveBucketStorageRef(employee!);

    if (typeof body.csv === "string" && body.csv.trim()) {
      await importLeaveBucketCsv(leaveRef, body.csv);

      return NextResponse.json(
        {
          success: true,
          message: "Leave bucket CSV imported successfully",
        },
        { status: 201 },
      );
    }

    const leaveType = normalizeLeaveType(body.leaveType);
    const duration = normalizeLeaveDuration(body.duration);
    const reason = String(body.reason ?? "").trim();

    if (leaveType === "birthday") {
      // Birthday leave is only valid on the employee's own birthday (this year).
      // The date always comes from the employee profile, never from the client.
      const leaveDateIso = formatBirthdayLeaveDateIso(employee!.birthdayDate ?? "");
      const isoParts = leaveDateIso.match(/^(\d{4})-(\d{2})-(\d{2})$/);

      if (!isoParts) {
        return NextResponse.json(
          {
            success: false,
            message:
              "Your date of birth is not set on your profile. Please ask HR to add it before applying for birthday leave.",
          },
          { status: 400 },
        );
      }

      const requestedDate = String(body.fromDate ?? "").trim();
      if (requestedDate && requestedDate !== leaveDateIso) {
        return NextResponse.json(
          {
            success: false,
            message: `Birthday leave can only be applied on your birthday (${formatIsoDateLabel(leaveDateIso)}).`,
          },
          { status: 400 },
        );
      }

      const birthdayDate = new Date(
        Number(isoParts[1]),
        Number(isoParts[2]) - 1,
        Number(isoParts[3]),
      );

      const today = formatIsoDate();
      if (leaveDateIso < today) {
        return NextResponse.json(
          {
            success: false,
            message:
              "Your birthday this year has already passed, so birthday leave can no longer be applied.",
          },
          { status: 400 },
        );
      }

      const rows = await readLeaveBucketRows(leaveRef);
      const usage = countLeaveBucketUsage(rows);

      const { assignments, error } = allocateLeaveDates({
        leaveType: "birthday",
        dates: [birthdayDate],
        duration: "full",
        usage,
        rows,
      });

      if (error) {
        return NextResponse.json({ success: false, message: error }, { status: 400 });
      }

      const grouped = groupAssignmentsByBucket(assignments);
      const groups = Array.from(grouped.entries()).map(([bucket, dates]) => ({
        leaveType: bucket,
        dates,
      }));

      await addGroupedLeaveDatesToBucket(leaveRef, groups, "full", "");

      const requestId = `LR-${Date.now()}`;
      const dateRange = formatIsoDateLabel(leaveDateIso);

      try {
        await notifyLeaveSubmitted({
          employeeSheetRow: employee!.sheetRow,
          employeeId: employee!.employeeId,
          employeeName: employee!.employeeName,
          leaveType: "birthday",
          dateRange,
          applicationId: `${employee!.employeeId}:birthday:${leaveDateIso}:${requestId}`,
        });
      } catch (notifyError) {
        console.error("Leave submit notification error:", notifyError);
      }

      return NextResponse.json(
        {
          success: true,
          requestId,
          message: "Birthday leave request submitted",
        },
        { status: 201 },
      );
    }

    const fromDate = String(body.fromDate ?? "").trim();
    const toDate = String(body.toDate ?? "").trim();

    if (!fromDate) {
      return NextResponse.json(
        {
          success: false,
          message: "From date is required",
        },
        { status: 400 },
      );
    }

    if (!toDate) {
      return NextResponse.json(
        {
          success: false,
          message: "To date is required",
        },
        { status: 400 },
      );
    }

    if (!reason) {
      return NextResponse.json(
        {
          success: false,
          message: "Reason is required",
        },
        { status: 400 },
      );
    }

    const startDate = parseIsoDate(fromDate);
    const endDate = parseIsoDate(toDate);

    if (!startDate || !endDate) {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid date values",
        },
        { status: 400 },
      );
    }

    if (startDate > endDate) {
      return NextResponse.json(
        {
          success: false,
          message: "From date cannot be after To date",
        },
        { status: 400 },
      );
    }

    const today = formatIsoDate();
    if (fromDate < today || toDate < today) {
      return NextResponse.json(
        {
          success: false,
          message: "Cannot apply leave for past dates",
        },
        { status: 400 },
      );
    }

    // Saturdays and Sundays are not working days, so they never use leave
    // (1 Jan Fri – 5 Jan Tue = 3 leave days: Fri, Mon, Tue).
    const { workingDates: leaveDates, weekendDays } = splitLeaveDates(startDate, endDate);
    if (leaveDates.length === 0) {
      return NextResponse.json(
        {
          success: false,
          message:
            "The selected dates fall on a weekend (Saturday or Sunday), so no leave is needed. Please choose working days.",
        },
        { status: 400 },
      );
    }

    const rows = await readLeaveBucketRows(leaveRef);
    const usage = countLeaveBucketUsage(rows);

    const { assignments, error } = allocateLeaveDates({
      leaveType,
      dates: leaveDates,
      duration,
      usage,
      rows,
    });

    if (error) {
      return NextResponse.json(
        {
          success: false,
          message: error,
        },
        { status: 400 },
      );
    }

    const grouped = groupAssignmentsByBucket(assignments);
    const groups = Array.from(grouped.entries()).map(([bucket, dates]) => ({
      leaveType: bucket,
      dates,
    }));

    await addGroupedLeaveDatesToBucket(leaveRef, groups, duration, reason);

    const requestId = `LR-${Date.now()}`;
    const dateRange = formatIsoDateRange(fromDate, toDate);

    try {
      await notifyLeaveSubmitted({
        employeeSheetRow: employee!.sheetRow,
        employeeId: employee!.employeeId,
        employeeName: employee!.employeeName,
        leaveType,
        dateRange,
        reason,
        applicationId: `${employee!.employeeId}:${fromDate}:${toDate}:${leaveType}:${requestId}`,
      });
    } catch (notifyError) {
      console.error("Leave submit notification error:", notifyError);
    }

    return NextResponse.json(
      {
        success: true,
        requestId,
        workingDays: leaveDates.length,
        skippedWeekendDays: weekendDays,
        message:
          weekendDays > 0
            ? `Leave request submitted for ${leaveDates.length} working day${leaveDates.length === 1 ? "" : "s"} (weekends are not counted)`
            : "Leave request submitted",
      },
      { status: 201 },
    );
  } catch (error: unknown) {
    console.error("POST Leave Request Error:", error);

    return NextResponse.json(
      {
        success: false,
        message: toApiErrorMessage(error, "Failed to submit leave request"),
      },
      { status: 500 },
    );
  }
});

export const GET = withActiveSession(async (_req, user) => {
  if (!roleCanApplyLeave(user.role)) {
    return NextResponse.json(
      { success: false, message: "Leave desk is not available for your role" },
      { status: 403 },
    );
  }

  try {
    const employee = await resolveAttendanceEmployee(user);

    if (!hasLeaveBucketStorage(employee)) {
      return NextResponse.json(
        {
          success: false,
          message: "Employee leave storage not found",
        },
        { status: 404 },
      );
    }

    const leaveRef = toLeaveBucketStorageRef(employee!);
    const rows = await readLeaveBucketRows(leaveRef);
    const usage = countLeaveBucketUsage(rows);
    const policyBalances = getLeavePolicyBalances(rows);
    const allApplications = await listLeaveApplications({
      employeeId: employee!.employeeId,
      employeeName: employee!.employeeName,
      attendanceSpreadsheetId: employee!.attendanceSpreadsheetId,
    });
    const applications = groupLeaveApplicationsForDisplay(
      allApplications.filter((application) => application.leaveType !== "unpaid"),
    );
    // Unpaid leave history: applications carry row references (so they can be cancelled);
    // legacy entries without a status are kept read-only.
    const unpaidApplications = groupLeaveApplicationsForDisplay(
      allApplications.filter((application) => application.leaveType === "unpaid"),
    );
    const legacyUnpaidLeaves = groupLeaveBucketEntriesForDisplay(
      listLeaveBucketEntries(rows, "unpaid").filter((entry) => !entry.status.trim()),
    );
    const unpaidLeaves = [...unpaidApplications, ...legacyUnpaidLeaves];

    return NextResponse.json({
      success: true,
      birthdayDate: formatBirthdayLeaveDate(employee!.birthdayDate),
      birthdayDateIso: formatBirthdayLeaveDateIso(employee!.birthdayDate),

      paid: policyBalances.paid,

      casual: policyBalances.casual,

      sick: policyBalances.sick,

      unpaid: {
        used: usage.unpaid,
        leaves: unpaidLeaves,
      },

      birthday: policyBalances.birthday,

      applications,
    });
  } catch (error) {
    console.error("GET Leave Balance Error:", error);

    return NextResponse.json(
      {
        success: false,
        message: toApiErrorMessage(error, "Failed to fetch leave balances"),
      },
      { status: 500 },
    );
  }
});
