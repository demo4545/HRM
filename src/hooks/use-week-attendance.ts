"use client";

import { useEffect, useMemo, useState } from "react";

import { getCurrentWeekDays, monthsCovered } from "@/components/dashboard/week-utils";
import { readResponseJson } from "@/lib/api/read-response-json";
import { toUserFacingFetchError } from "@/lib/api/user-facing-error";
import { WORKING_STATUS } from "@/lib/attendance/constants";
import { normalizeSheetDate } from "@/lib/attendance/time";

export type WeekDayCounts = { present: number; onLeave: number };

type AllAttendanceRecord = {
  date: string;
  status: string;
  punchIn: string;
};

const CACHE_TTL_MS = 2 * 60 * 1000;
const weekCache = new Map<string, { expiresAt: number; value: Record<string, WeekDayCounts> }>();

async function loadWeekCounts(
  months: Array<{ year: number; month: number }>,
): Promise<Record<string, WeekDayCounts>> {
  const cacheKey = months.map((item) => `${item.year}-${item.month}`).join("|");
  const cached = weekCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return cached.value;

  const groups = await Promise.all(
    months.map(({ year, month }) =>
      fetch(`/api/attendance?scope=all&year=${year}&month=${month}`, { cache: "no-store" }).then(
        async (response) => {
          const data = await readResponseJson<{
            success?: boolean;
            message?: string;
            records?: AllAttendanceRecord[];
          }>(response, "fetch");
          if (!response.ok || !data.success) {
            throw new Error(data.message ?? "Failed to load attendance");
          }
          return data.records ?? [];
        },
      ),
    ),
  );

  const counts: Record<string, WeekDayCounts> = {};
  for (const record of groups.flat()) {
    const iso = normalizeSheetDate(record.date);
    if (!iso) continue;
    const entry = (counts[iso] ??= { present: 0, onLeave: 0 });
    if (record.status?.trim() === WORKING_STATUS.ON_LEAVE && !record.punchIn?.trim()) {
      entry.onLeave += 1;
    } else if (record.punchIn?.trim()) {
      entry.present += 1;
    }
  }

  weekCache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, value: counts });
  return counts;
}

/**
 * Present / on-leave head-counts per day for the current week (HR / Admin only).
 * Shared by the Attendance This Week chart, the Present Today tile and the greeting.
 */
export function useWeekAttendance(enabled: boolean) {
  const days = useMemo(() => getCurrentWeekDays(5), []);
  const [counts, setCounts] = useState<Record<string, WeekDayCounts>>({});
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;

    loadWeekCounts(monthsCovered(days))
      .then((value) => {
        if (cancelled) return;
        setCounts(value);
        setError(null);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(toUserFacingFetchError(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [enabled, days]);

  return { days, counts, loading, error };
}
