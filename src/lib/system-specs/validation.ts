import { z } from "zod";

import { DEVICE_FIELDS, type DeviceFieldKey } from "@/lib/system-specs/types";

/** Keys look like "laptop.0.name", "logins.1.password", "ramGb" or "form". */
export type SpecsErrors = Record<string, string>;

type DeviceLike = { name?: string; serialNumber?: string };
type LoginLike = { username?: string; password?: string };

/** Works for both the form state (client) and the parsed request body (server). */
export type SpecsValidationInput = Partial<Record<DeviceFieldKey, DeviceLike[]>> & {
  ramGb?: string;
  logins?: LoginLike[];
};

const text = z.string().trim();
const ramSchema = text.regex(/^[1-9]\d*$/, "Enter a whole number greater than 0");

const isFilled = (value?: string) => (value ?? "").trim().length > 0;

export function validateSystemSpecs(input: SpecsValidationInput): SpecsErrors {
  const errors: SpecsErrors = {};
  let hasAnyValue = false;

  for (const { key } of DEVICE_FIELDS) {
    (input[key] ?? []).forEach((item, index) => {
      const hasName = isFilled(item.name);
      const hasSerial = isFilled(item.serialNumber);
      if (hasName || hasSerial) hasAnyValue = true;
      if (hasName && !hasSerial)
        errors[`${key}.${index}.serialNumber`] = "Serial number is required";
      if (hasSerial && !hasName) errors[`${key}.${index}.name`] = "Name is required";
    });
  }

  if (isFilled(input.ramGb)) {
    hasAnyValue = true;
    const result = ramSchema.safeParse(input.ramGb);
    if (!result.success) errors.ramGb = result.error.issues[0]?.message ?? "Invalid RAM value";
  }

  (input.logins ?? []).forEach((item, index) => {
    const hasUser = isFilled(item.username);
    const hasPass = isFilled(item.password);
    if (hasUser || hasPass) hasAnyValue = true;
    if (hasUser && !hasPass) errors[`logins.${index}.password`] = "Password is required";
    if (hasPass && !hasUser) errors[`logins.${index}.username`] = "Username is required";
  });

  if (!hasAnyValue && Object.keys(errors).length === 0) {
    errors.form = "Enter at least one device before saving.";
  }

  return errors;
}

export const hasSpecsErrors = (errors: SpecsErrors) => Object.keys(errors).length > 0;
