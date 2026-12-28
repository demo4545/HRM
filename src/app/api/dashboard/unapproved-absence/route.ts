import { NextResponse } from "next/server";

import { listUnapprovedAbsenceEmployees } from "@/lib/attendance/unapproved-absence";
import { withActiveSession } from "@/lib/auth/api-guard";
import { canManageEmployees } from "@/lib/auth/roles";
import { notificationDateIso } from "@/lib/notifications/automation-date";
import { toApiErrorMessage } from "@/lib/api/user-facing-error";

function isValidDateIso(value: string): boolean {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return false;

  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/**
 * Employees with no punch-in (and no approved leave) on a date, for the "Who's Out" card.
 * Every signed-in role can read it. HR / Admin may pick any date; everyone else always gets
 * today, and only the name and date are returned (no employee IDs or profile images).
 */
export const GET = withActiveSession(async (req, user) => {
  try {
    const { searchParams } = new URL(req.url);
    const canSelectDate = canManageEmployees(user.role);
    const date = canSelectDate
      ? searchParams.get("date")?.trim() || notificationDateIso()
      : notificationDateIso();

    if (!isValidDateIso(date)) {
      return NextResponse.json(
        { success: false, message: "Date must be a valid YYYY-MM-DD value" },
        { status: 400 },
      );
    }

    const absent = await listUnapprovedAbsenceEmployees(date);
    const employees = canSelectDate
      ? absent
      : absent.map((employee) => ({
          ...employee,
          employeeSheetRow: 0,
          employeeId: "",
          profileImage: "",
        }));

    return NextResponse.json({
      success: true,
      date,
      count: employees.length,
      employees,
    });
  } catch (error) {
    console.error("GET Dashboard Unapproved Absence Error:", error);

    return NextResponse.json(
      {
        success: false,
        message: toApiErrorMessage(error, "Failed to load unapproved absence employees"),
      },
      { status: 500 },
    );
  }
});
