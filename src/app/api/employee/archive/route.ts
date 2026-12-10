import { NextResponse } from "next/server";

import { withActiveSession } from "@/lib/auth/api-guard";
import { canManageEmployees } from "@/lib/auth/server";
import {
  headerToFormKey,
  isEmployeeArchived,
  isEmployeeStatusActive,
  sheetRowToForm,
  withSheetRowUpdatedAt,
  type EmployeeFormState,
} from "@/lib/employee";
import {
  getEmployeeBySheetRow,
  getEmployeeSheetHeaders,
  updateEmployeeRow,
} from "@/lib/employees/repository";
import { clearActiveEmployeesCache } from "@/lib/notifications/recipients";
import { toApiErrorMessage } from "@/lib/api/user-facing-error";

/** Set the given form fields on a row, including clearing them with "". */
function applyFields(
  headers: string[],
  row: string[],
  fields: Partial<EmployeeFormState>,
): string[] {
  return headers.map((header, index) => {
    const key = headerToFormKey(header);
    if (key && fields[key] !== undefined) return String(fields[key]);
    return row[index] ?? "";
  });
}

/**
 * POST { sheetRow, action: "archive" | "restore" }
 *
 * Archive hides an INACTIVE employee from the directory and every picker.
 * Nothing is deleted: attendance, payroll, leave and documents stay as they are.
 * Restore brings the employee back as Inactive (HR can then re-activate them).
 */
export const POST = withActiveSession(async (req, user) => {
  try {
    if (!canManageEmployees(user.role)) {
      return NextResponse.json(
        { success: false, message: "You do not have permission to archive or restore employees." },
        { status: 403 },
      );
    }

    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const sheetRow = Number(body.sheetRow);
    const action = String(body.action ?? "")
      .trim()
      .toLowerCase();

    if (!Number.isFinite(sheetRow) || sheetRow < 2) {
      return NextResponse.json(
        { success: false, message: "A valid employee is required." },
        { status: 400 },
      );
    }
    if (action !== "archive" && action !== "restore") {
      return NextResponse.json(
        { success: false, message: "action must be archive or restore." },
        { status: 400 },
      );
    }

    // Also makes sure the Archived / Archived At / Archived By columns exist.
    const headers = await getEmployeeSheetHeaders();
    const record = await getEmployeeBySheetRow(sheetRow);
    if (!record) {
      return NextResponse.json({ success: false, message: "Employee not found." }, { status: 404 });
    }

    const row = record.row;
    const form = sheetRowToForm(headers, row);
    const alreadyArchived = isEmployeeArchived(form.archived);

    if (action === "archive") {
      if (isEmployeeStatusActive(form.status)) {
        return NextResponse.json(
          {
            success: false,
            message: "Only inactive employees can be archived. Offboard the employee first.",
          },
          { status: 400 },
        );
      }
      if (alreadyArchived) {
        return NextResponse.json(
          { success: false, message: "This employee is already archived." },
          { status: 409 },
        );
      }
    } else if (!alreadyArchived) {
      return NextResponse.json(
        { success: false, message: "This employee is not archived." },
        { status: 409 },
      );
    }

    const actor = user.name || user.email || user.id;
    const fields: Partial<EmployeeFormState> =
      action === "archive"
        ? { archived: "Yes", archivedAt: new Date().toISOString(), archivedBy: actor }
        : { archived: "", archivedAt: "", archivedBy: "" };

    const rowValues = withSheetRowUpdatedAt(headers, applyFields(headers, row, fields));
    await updateEmployeeRow(sheetRow, rowValues);
    clearActiveEmployeesCache();

    console.info(`[employees] ${action.toUpperCase()} by ${actor}: row ${sheetRow} (${form.name})`);

    return NextResponse.json({
      success: true,
      message:
        action === "archive"
          ? "Employee archived. All records are preserved."
          : "Employee restored. They are listed as Inactive.",
    });
  } catch (error: unknown) {
    console.error("Archive employee error:", error);
    return NextResponse.json(
      { success: false, message: toApiErrorMessage(error, "Failed to update employee.") },
      { status: 500 },
    );
  }
});
