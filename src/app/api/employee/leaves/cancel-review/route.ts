import { NextResponse } from "next/server";

import { withActiveSession } from "@/lib/auth/api-guard";
import { canManageEmployees } from "@/lib/auth/roles";
import {
  buildLeaveApplicationId,
  getLeaveApplicationAtRow,
  reviewLeaveCancellation,
} from "@/lib/attendance/leave-approvals";
import { LEAVE_BUCKET_COLUMN_GROUPS } from "@/lib/attendance/leave-bucket-layout";
import type { LeaveBucketType } from "@/lib/attendance/leave-bucket-layout";
import {
  findEmployeeByAttendanceSpreadsheetId,
  findEmployeeByEmployeeId,
} from "@/lib/notifications/employee-lookup";
import { notifyLeaveCancellationReviewed } from "@/lib/notifications/leave-events";
import { toApiErrorMessage } from "@/lib/api/user-facing-error";

function normalizeDecision(value: unknown): "approve" | "reject" | null {
  const normalized = String(value ?? "")
    .trim()
    .toLowerCase();

  if (normalized === "approve" || normalized === "approved" || normalized === "accept") {
    return "approve";
  }
  if (normalized === "reject" || normalized === "rejected" || normalized === "decline") {
    return "reject";
  }
  return null;
}

/** HR / Admin approves or declines an employee's request to cancel approved leave. */
export const PATCH = withActiveSession(async (req, user) => {
  if (!canManageEmployees(user.role)) {
    return NextResponse.json({ success: false, message: "Forbidden" }, { status: 403 });
  }

  try {
    const body = await req.json();
    const employeeId = String(body.employeeId ?? "").trim();
    const attendanceSpreadsheetId = String(body.attendanceSpreadsheetId ?? "").trim();
    const rowIndex = Number(body.rowIndex);
    const leaveType = String(body.leaveType ?? "")
      .trim()
      .toLowerCase() as LeaveBucketType;
    const decision = normalizeDecision(body.decision);
    const rejectReason = String(body.rejectReason ?? "").trim();

    if (
      (!employeeId && !attendanceSpreadsheetId) ||
      !Number.isInteger(rowIndex) ||
      rowIndex < 1 ||
      !Object.prototype.hasOwnProperty.call(LEAVE_BUCKET_COLUMN_GROUPS, leaveType)
    ) {
      return NextResponse.json(
        { success: false, message: "Invalid leave application reference" },
        { status: 400 },
      );
    }

    if (!decision) {
      return NextResponse.json(
        { success: false, message: "Decision must be approve or reject" },
        { status: 400 },
      );
    }

    if (decision === "reject" && !rejectReason) {
      return NextResponse.json(
        { success: false, message: "A reason is required to keep the leave" },
        { status: 400 },
      );
    }

    const employee =
      (employeeId ? await findEmployeeByEmployeeId(employeeId) : null) ??
      (attendanceSpreadsheetId
        ? await findEmployeeByAttendanceSpreadsheetId(attendanceSpreadsheetId)
        : null);

    if (!employee) {
      return NextResponse.json(
        { success: false, message: "Employee not found for leave application" },
        { status: 404 },
      );
    }

    const resolvedSpreadsheetId = attendanceSpreadsheetId || employee.attendanceSpreadsheetId || "";

    const matchingApplication = await getLeaveApplicationAtRow({
      attendanceSpreadsheetId: resolvedSpreadsheetId,
      rowIndex,
      leaveType,
      employeeId: employee.employeeId,
      employeeName: employee.employeeName,
    });

    await reviewLeaveCancellation({
      employeeId: employee.employeeId,
      attendanceSpreadsheetId: resolvedSpreadsheetId,
      rowIndex,
      leaveType,
      decision,
    });

    try {
      await notifyLeaveCancellationReviewed({
        context: {
          employeeSheetRow: employee.sheetRow,
          employeeId: employee.employeeId,
          employeeName: employee.employeeName,
          leaveType,
          dateRange: matchingApplication?.date ?? "your selected dates",
          duration: matchingApplication?.duration,
          reason: matchingApplication?.reason,
          applicationId: `${buildLeaveApplicationId({
            employeeId: employee.employeeId,
            attendanceSpreadsheetId: resolvedSpreadsheetId,
            rowIndex,
            leaveType,
          })}:${Date.now()}`,
        },
        decision,
        rejectReason,
      });
    } catch (notifyError) {
      console.error("Leave cancellation review notification error:", notifyError);
    }

    return NextResponse.json({
      success: true,
      message:
        decision === "approve"
          ? "Leave cancelled and balance restored"
          : "Cancellation declined; leave remains approved",
    });
  } catch (error) {
    console.error("PATCH Leave Cancellation Review Error:", error);

    return NextResponse.json(
      {
        success: false,
        message: toApiErrorMessage(error, "Failed to review leave cancellation"),
      },
      { status: 500 },
    );
  }
});
