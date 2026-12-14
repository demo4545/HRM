import { NextResponse } from "next/server";

import { toApiErrorMessage } from "@/lib/api/user-facing-error";
import { withActiveSession } from "@/lib/auth/api-guard";
import { isEmployeeStatusActive, sheetRowToForm } from "@/lib/employee";
import { listAllEmployeeRows } from "@/lib/employees/repository";
import { notificationDateIso } from "@/lib/notifications/automation-date";

const LOOKAHEAD_DAYS = 60;
const MAX_RESULTS = 12;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Month/day (1-based month) from the stored birthday, whatever format the sheet uses. */
function parseBirthdayMonthDay(value: string): { month: number; day: number } | null {
  const trimmed = value.trim();
  if (!trimmed) return null;

  const isoMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) return { month: Number(isoMatch[2]), day: Number(isoMatch[3]) };

  const slashMatch = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (slashMatch) return { month: Number(slashMatch[2]), day: Number(slashMatch[1]) };

  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    return { month: parsed.getMonth() + 1, day: parsed.getDate() };
  }
  return null;
}

function utcDay(year: number, month: number, day: number): number {
  return Date.UTC(year, month - 1, day);
}

/**
 * Upcoming birthdays (name + date only) for the dashboard. Available to every signed-in role:
 * no other personal data is returned.
 */
export const GET = withActiveSession(async () => {
  try {
    const todayIso = notificationDateIso();
    const [year, month, day] = todayIso.split("-").map(Number);
    const today = utcDay(year, month, day);

    const records = await listAllEmployeeRows();
    const birthdays: Array<{
      id: string;
      employeeName: string;
      date: string;
      daysUntil: number;
    }> = [];

    for (const record of records) {
      const form = sheetRowToForm(record.headers, record.row);
      if (!isEmployeeStatusActive(form.status)) continue;

      const monthDay = parseBirthdayMonthDay(form.birthdayDate);
      if (!monthDay) continue;

      let next = utcDay(year, monthDay.month, monthDay.day);
      if (next < today) next = utcDay(year + 1, monthDay.month, monthDay.day);

      const daysUntil = Math.round((next - today) / DAY_MS);
      if (daysUntil > LOOKAHEAD_DAYS) continue;

      birthdays.push({
        id: `${record.sheetRow}`,
        employeeName: form.name.trim() || "Employee",
        date: new Date(next).toISOString().slice(0, 10),
        daysUntil,
      });
    }

    birthdays.sort(
      (left, right) =>
        left.daysUntil - right.daysUntil || left.employeeName.localeCompare(right.employeeName),
    );

    return NextResponse.json({ success: true, birthdays: birthdays.slice(0, MAX_RESULTS) });
  } catch (error) {
    console.error("GET Dashboard Upcoming Birthdays Error:", error);

    return NextResponse.json(
      {
        success: false,
        message: toApiErrorMessage(error, "Failed to load upcoming birthdays"),
      },
      { status: 500 },
    );
  }
});
