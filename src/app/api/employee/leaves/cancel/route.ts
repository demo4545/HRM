import { NextResponse } from "next/server";

import { withActiveSession } from "@/lib/auth/api-guard";
import { roleCanApplyLeave } from "@/lib/attendance/absence-gate";
import { resolveAttendanceEmployee } from "@/lib/attendance/employee";
import { LEAVE_BUCKET_COLUMN_GROUPS } from "@/lib/attendance/leave-bucket-layout";
import type { LeaveBucketType } from "@/lib/attendance/leave-bucket-layout";
import { hasLeaveBucketStorage } from "@/lib/attendance/leave-bucket/repository";
import {
  buildLeaveApplicationId,
  cancelLeaveApplications,
  type LeaveApplication,
  type LeaveCancelRef,
} from "@/lib/attendance/leave-approvals";
import { groupLeaveApplicationsForDisplay } from "@/lib/attendance/leave-range-display";
import { formatIsoDate } from "@/lib/attendance/time";
import {
  notifyLeaveCancellationRequested,
  notifyLeaveWithdrawn,
} from "@/lib/notifications/leave-events";
import { toApiErrorMessage } from "@/lib/api/user-facing-error";

const MAX_ITEMS = 62;
const MAX_REASON_LENGTH = 500;

function parseItems(value: unknown): LeaveCancelRef[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_ITEMS) return null;

  const items: LeaveCancelRef[] = [];
  for (const entry of value) {
    const rowIndex = Number((entry as { rowIndex?: unknown })?.rowIndex);
    const leaveType = String((entry as { leaveType?: unknown })?.leaveType ?? "")
      .trim()
      .toLowerCase() as LeaveBucketType;

    if (!Number.isInteger(rowIndex) || rowIndex < 1) return null;
    if (!Object.prototype.hasOwnProperty.call(LEAVE_BUCKET_COLUMN_GROUPS, leaveType)) return null;

    items.push({ rowIndex, leaveType });
  }
  return items;
}

/** Human label such as "25/12/2026" or "24/12/2026 - 26/12/2026, 30/12/2026". */
function describeDateRange(applications: LeaveApplication[]): string {
  return groupLeaveApplicationsForDisplay(applications)
    .map((application) => application.date)
    .join(", ");
}

function groupByLeaveType(applications: LeaveApplication[]): LeaveApplication[][] {
  const groups = new Map<string, LeaveApplication[]>();
  for (const application of applications) {
    const list = groups.get(application.leaveType) ?? [];
    list.push(application);
    groups.set(application.leaveType, list);
  }
  return Array.from(groups.values());
}

/**
 * Employee cancels / withdraws their own leave.
 *  - Applied (pending)  -> withdrawn immediately.
 *  - Accepted (future)  -> cancellation request sent to HR for approval.
 */
export const POST = withActiveSession(async (req, user) => {
  if (!roleCanApplyLeave(user.role)) {
    return NextResponse.json(
      { success: false, message: "Leave cancellation is not available for your role" },
      { status: 403 },
    );
  }

  try {
    const body = await req.json();
    const items = parseItems(body.items);
    const reason = String(body.reason ?? "")
      .trim()
      .slice(0, MAX_REASON_LENGTH);

    if (!items) {
      return NextResponse.json(
        { success: false, message: "Invalid leave application reference" },
        { status: 400 },
      );
    }

    // The employee always comes from the session, never from the request body.
    const employee = await resolveAttendanceEmployee(user);

    if (!hasLeaveBucketStorage(employee)) {
      return NextResponse.json(
        { success: false, message: "Employee leave storage not found" },
        { status: 404 },
      );
    }

    const outcome = await cancelLeaveApplications({
      employeeId: employee!.employeeId,
      employeeName: employee!.employeeName,
      attendanceSpreadsheetId: employee!.attendanceSpreadsheetId,
      items,
      reason,
      todayIso: formatIsoDate(),
    });

    const processed = outcome.withdrawn.length + outcome.cancellationRequested.length;

    if (processed === 0) {
      return NextResponse.json(
        {
          success: false,
          message: outcome.skipped[0]?.message ?? "Nothing to cancel for this leave",
        },
        { status: 400 },
      );
    }

    const requestToken = Date.now();

    for (const group of groupByLeaveType(outcome.withdrawn)) {
      try {
        await notifyLeaveWithdrawn({
          employeeSheetRow: employee!.sheetRow,
          employeeId: employee!.employeeId,
          employeeName: employee!.employeeName,
          leaveType: group[0].leaveType,
          dateRange: describeDateRange(group),
          duration: group[0].duration,
          reason: group[0].reason,
          cancelReason: reason,
          applicationId: `${buildLeaveApplicationId({
            employeeId: employee!.employeeId,
            attendanceSpreadsheetId: employee!.attendanceSpreadsheetId,
            rowIndex: group[0].rowIndex,
            leaveType: group[0].leaveType,
          })}:${requestToken}`,
        });
      } catch (notifyError) {
        console.error("Leave withdraw notification error:", notifyError);
      }
    }

    for (const group of groupByLeaveType(outcome.cancellationRequested)) {
      try {
        await notifyLeaveCancellationRequested({
          employeeSheetRow: employee!.sheetRow,
          employeeId: employee!.employeeId,
          employeeName: employee!.employeeName,
          leaveType: group[0].leaveType,
          dateRange: describeDateRange(group),
          duration: group[0].duration,
          reason: group[0].reason,
          cancelReason: reason,
          applicationId: `${buildLeaveApplicationId({
            employeeId: employee!.employeeId,
            attendanceSpreadsheetId: employee!.attendanceSpreadsheetId,
            rowIndex: group[0].rowIndex,
            leaveType: group[0].leaveType,
          })}:${requestToken}`,
        });
      } catch (notifyError) {
        console.error("Leave cancellation request notification error:", notifyError);
      }
    }

    const parts: string[] = [];
    if (outcome.withdrawn.length > 0) {
      parts.push("Leave request withdrawn");
    }
    if (outcome.cancellationRequested.length > 0) {
      parts.push("Cancellation request sent to HR for approval");
    }

    return NextResponse.json({
      success: true,
      withdrawn: outcome.withdrawn.length,
      cancellationRequested: outcome.cancellationRequested.length,
      skipped: outcome.skipped.length,
      message: parts.join(". "),
    });
  } catch (error) {
    console.error("POST Leave Cancel Error:", error);

    return NextResponse.json(
      {
        success: false,
        message: toApiErrorMessage(error, "Failed to cancel leave request"),
      },
      { status: 500 },
    );
  }
});
