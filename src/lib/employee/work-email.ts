import { listAllEmployeeRows } from "@/lib/employees/repository";

import { headerToFormKey } from "./form";
import type { EmployeeFieldErrors } from "./validation";

export const WORK_EMAIL_IN_USE_MESSAGE = "This work email is already used by another employee.";

/**
 * Server-only. Returns `{ workEmail: message }` when another employee already
 * has this work email (case-insensitive), otherwise `{}`.
 * Pass `excludeSheetRow` when editing so an employee does not clash with themselves.
 */
export async function workEmailUniquenessErrors(
  workEmail: string,
  excludeSheetRow?: number,
): Promise<EmployeeFieldErrors> {
  const target = workEmail.trim().toLowerCase();
  if (!target) return {};

  const records = await listAllEmployeeRows();
  for (const record of records) {
    if (excludeSheetRow != null && record.sheetRow === excludeSheetRow) continue;

    const column = record.headers.findIndex((header) => headerToFormKey(header) === "workEmail");
    if (column < 0) continue;

    if (
      String(record.row[column] ?? "")
        .trim()
        .toLowerCase() === target
    ) {
      return { workEmail: WORK_EMAIL_IN_USE_MESSAGE };
    }
  }
  return {};
}
