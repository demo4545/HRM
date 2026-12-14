import { isWeekend } from "@/lib/payroll/working-days";

export type DayStatus = {
  /** True on weekends and on company holidays where the office is closed. */
  nonWorking: boolean;
  kind: "weekend" | "holiday" | null;
  /** "Weekend", "Office closed", or "" on a normal working day. */
  label: string;
  /** Name of the closing holiday when kind is "holiday". */
  holidayName: string;
  /** Full weekday name, e.g. "Sunday". */
  weekday: string;
};

const WORKING_DAY: DayStatus = {
  nonWorking: false,
  kind: null,
  label: "",
  holidayName: "",
  weekday: "",
};

/** True when the ISO date (YYYY-MM-DD) falls on a Saturday or Sunday. */
export function isWeekendIso(iso: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return false;
  return isWeekend(Number(match[1]), Number(match[2]), Number(match[3]));
}

/**
 * Is this date a normal working day?
 * Weekends (Sat/Sun) and company "leave" holidays (office closed) are non-working.
 * `officeClosed` maps ISO date → holiday name.
 */
export function getDayStatus(iso: string, officeClosed?: ReadonlyMap<string, string>): DayStatus {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return WORKING_DAY;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const weekday = new Intl.DateTimeFormat("en-IN", { weekday: "long" }).format(
    new Date(year, month - 1, day),
  );

  if (isWeekend(year, month, day)) {
    return { nonWorking: true, kind: "weekend", label: "Weekend", holidayName: "", weekday };
  }

  const holidayName = officeClosed?.get(iso);
  if (holidayName !== undefined) {
    return { nonWorking: true, kind: "holiday", label: "Office closed", holidayName, weekday };
  }

  return { ...WORKING_DAY, weekday };
}
