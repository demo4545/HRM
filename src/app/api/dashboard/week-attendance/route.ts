import { NextResponse } from "next/server";

import { getWeekAttendanceSummary } from "@/lib/attendance/week-summary";
import { formatIsoDate } from "@/lib/attendance/time";
import { toApiErrorMessage } from "@/lib/api/user-facing-error";
import { withActiveSession } from "@/lib/auth/api-guard";
import { canManageEmployees } from "@/lib/auth/roles";
import { weekDaysFor } from "@/lib/dashboard/week";

function isValidDateIso(value: string): boolean {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return false;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/**
 * HR / Super Admin: present, on-leave and absent head-counts for Monday–Friday of the
 * week containing `date`. Built from the same sources as the Who's Out card and the
 * No punch-in tile, so the numbers match for the same day.
 */
export const GET = withActiveSession(async (req, user) => {
  if (!canManageEmployees(user.role)) {
    return NextResponse.json({ success: false, message: "Forbidden" }, { status: 403 });
  }

  try {
    const { searchParams } = new URL(req.url);
    const date = searchParams.get("date")?.trim() || formatIsoDate();
    if (!isValidDateIso(date)) {
      return NextResponse.json(
        { success: false, message: "Date must be a valid YYYY-MM-DD value" },
        { status: 400 },
      );
    }

    const summary = await getWeekAttendanceSummary(weekDaysFor(date, 5));
    return NextResponse.json({ success: true, ...summary });
  } catch (error) {
    console.error("GET Dashboard Week Attendance Error:", error);
    return NextResponse.json(
      { success: false, message: toApiErrorMessage(error, "Failed to load weekly attendance") },
      { status: 500 },
    );
  }
});
