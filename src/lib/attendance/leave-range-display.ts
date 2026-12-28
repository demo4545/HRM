import type { LeaveApplication } from "@/lib/attendance/leave-approvals";
import { leaveDaysFromRecord } from "@/lib/attendance/leave-display";
import type { LeaveBucketEntry } from "@/lib/attendance/leave-policy";

type LeaveRangeGroupable = {
  date: string;
  duration: string;
  reason: string;
  status: string;
  rejectReason: string;
  days?: number;
};

export function parseLeaveDisplayDate(value: string): Date | null {
  const trimmed = value.trim().split(" - ")[0]?.trim() ?? "";
  if (!trimmed) return null;

  const slashMatch = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (slashMatch) {
    const day = Number(slashMatch[1]);
    const month = Number(slashMatch[2]);
    const year = Number(slashMatch[3]);
    const date = new Date(year, month - 1, day);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  const isoMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    const date = new Date(year, month - 1, day);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function formatLeaveDisplayDate(date: Date): string {
  return `${date.getDate()}/${date.getMonth() + 1}/${date.getFullYear()}`;
}

export function formatLeaveDateRange(start: Date, end: Date): string {
  const startLabel = formatLeaveDisplayDate(start);
  if (
    start.getFullYear() === end.getFullYear() &&
    start.getMonth() === end.getMonth() &&
    start.getDate() === end.getDate()
  ) {
    return startLabel;
  }

  return `${startLabel} - ${formatLeaveDisplayDate(end)}`;
}

/**
 * True when `current` is the next working day after `previous`. Saturdays and Sundays are
 * skipped, so leave taken on Fri 1 Jan and Mon 4 Jan is shown as one range.
 */
function isConsecutiveWorkingDay(previous: Date, current: Date): boolean {
  const next = new Date(previous);
  do {
    next.setDate(next.getDate() + 1);
  } while (next.getDay() === 0 || next.getDay() === 6);

  return (
    next.getFullYear() === current.getFullYear() &&
    next.getMonth() === current.getMonth() &&
    next.getDate() === current.getDate()
  );
}

function recordDays(record: LeaveRangeGroupable): number {
  return leaveDaysFromRecord({
    date: record.date,
    duration: record.duration,
    days: record.days,
  });
}

function recordRowIndex(record: unknown): number | null {
  const value = (record as { rowIndex?: unknown }).rowIndex;
  return typeof value === "number" && Number.isInteger(value) ? value : null;
}

function groupLeaveRecordsIntoRanges<T extends LeaveRangeGroupable & { id?: string }>(
  records: T[],
  groupBy: (record: T) => string,
): Array<T & { date: string; days: number; rowIndexes?: number[] }> {
  if (records.length === 0) return [];

  const buckets = new Map<string, T[]>();

  for (const record of records) {
    const key = groupBy(record);
    const list = buckets.get(key) ?? [];
    list.push(record);
    buckets.set(key, list);
  }

  const grouped: Array<T & { date: string; days: number; rowIndexes?: number[] }> = [];

  for (const bucket of buckets.values()) {
    const sorted = [...bucket].sort((left, right) => {
      const leftTime = parseLeaveDisplayDate(left.date)?.getTime() ?? 0;
      const rightTime = parseLeaveDisplayDate(right.date)?.getTime() ?? 0;
      return leftTime - rightTime;
    });

    let rangeStart = sorted[0];
    let rangeEnd = sorted[0];
    let rangeDays = recordDays(rangeStart);
    let rangeRowIndexes: number[] = [];
    const startRow = recordRowIndex(rangeStart);
    if (startRow != null) rangeRowIndexes.push(startRow);

    const flushRange = () => {
      const startDate = parseLeaveDisplayDate(rangeStart.date);
      const endDate = parseLeaveDisplayDate(rangeEnd.date);
      const date =
        startDate && endDate ? formatLeaveDateRange(startDate, endDate) : rangeStart.date;

      // Keep React keys unique when one leave type splits into multiple ranges.
      const baseId = typeof rangeStart.id === "string" ? rangeStart.id : "";
      const uniqueId = baseId ? `${baseId}:${date}` : undefined;

      grouped.push({
        ...rangeStart,
        ...(uniqueId ? { id: uniqueId } : {}),
        date,
        days: rangeDays,
        // Every leave-bucket row merged into this display range (used by cancel/withdraw).
        ...(rangeRowIndexes.length > 0 ? { rowIndexes: [...rangeRowIndexes] } : {}),
      });
    };

    for (let index = 1; index < sorted.length; index++) {
      const current = sorted[index];
      const previousDate = parseLeaveDisplayDate(rangeEnd.date);
      const currentDate = parseLeaveDisplayDate(current.date);

      if (previousDate && currentDate && isConsecutiveWorkingDay(previousDate, currentDate)) {
        rangeEnd = current;
        rangeDays += recordDays(current);
        const currentRow = recordRowIndex(current);
        if (currentRow != null) rangeRowIndexes.push(currentRow);
        continue;
      }

      flushRange();
      rangeStart = current;
      rangeEnd = current;
      rangeDays = recordDays(current);
      rangeRowIndexes = [];
      const nextRow = recordRowIndex(current);
      if (nextRow != null) rangeRowIndexes.push(nextRow);
    }

    flushRange();
  }

  return grouped.sort((left, right) => {
    const leftTime = parseLeaveDisplayDate(left.date)?.getTime() ?? 0;
    const rightTime = parseLeaveDisplayDate(right.date)?.getTime() ?? 0;
    return rightTime - leftTime;
  });
}

export function groupLeaveBucketEntriesForDisplay(entries: LeaveBucketEntry[]): LeaveBucketEntry[] {
  return groupLeaveRecordsIntoRanges(entries, (record) =>
    [record.duration, record.reason, record.status, record.rejectReason].join("\0"),
  );
}

export function groupLeaveApplicationsForDisplay(
  applications: LeaveApplication[],
): LeaveApplication[] {
  return groupLeaveRecordsIntoRanges(applications, (record) =>
    [record.leaveType, record.duration, record.reason, record.status, record.rejectReason].join(
      "\0",
    ),
  );
}
