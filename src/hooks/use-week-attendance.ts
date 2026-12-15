"use client";

import { useEffect, useMemo, useState } from "react";

import { getWeekDays } from "@/components/dashboard/week-utils";
import { readResponseJson } from "@/lib/api/read-response-json";
import { toUserFacingFetchError } from "@/lib/api/user-facing-error";

export type WeekDayCounts = {
  present: number;
  onLeave: number;
  absent: number;
  /** True for working days that have started; false for future days, weekends and holidays. */
  evaluated: boolean;
  nonWorking: "weekend" | "holiday" | null;
};

type WeekData = { counts: Record<string, WeekDayCounts>; totalEmployees: number };

type ApiDay = WeekDayCounts & { date: string };

const CACHE_TTL_MS = 60 * 1000;
const weekCache = new Map<string, { expiresAt: number; value: WeekData }>();
const weekRequests = new Map<string, Promise<WeekData>>();

/** One request per week, shared by every card that asks for it (the greeting, tile and chart). */
function loadWeek(mondayIso: string): Promise<WeekData> {
  const cached = weekCache.get(mondayIso);
  if (cached && cached.expiresAt > Date.now()) return Promise.resolve(cached.value);

  const pending = weekRequests.get(mondayIso);
  if (pending) return pending;

  const request = fetch(`/api/dashboard/week-attendance?date=${encodeURIComponent(mondayIso)}`, {
    cache: "no-store",
  })
    .then(async (response) => {
      const data = await readResponseJson<{
        success?: boolean;
        message?: string;
        days?: ApiDay[];
        totalEmployees?: number;
      }>(response, "fetch");
      if (!response.ok || !data.success) {
        throw new Error(data.message ?? "Failed to load attendance");
      }

      const counts: Record<string, WeekDayCounts> = {};
      for (const day of data.days ?? []) {
        counts[day.date] = {
          present: day.present,
          onLeave: day.onLeave,
          absent: day.absent,
          evaluated: day.evaluated,
          nonWorking: day.nonWorking,
        };
      }
      const value = { counts, totalEmployees: data.totalEmployees ?? 0 };
      weekCache.set(mondayIso, { expiresAt: Date.now() + CACHE_TTL_MS, value });
      return value;
    })
    .finally(() => {
      weekRequests.delete(mondayIso);
    });

  weekRequests.set(mondayIso, request);
  return request;
}

/**
 * Present / on-leave / absent head-counts for Monday–Friday of the week containing
 * `anchorIso` (default: today). HR / Admin only.
 *
 * The numbers come from the same sources as the Who's Out card and the No punch-in tile,
 * so any day shows identical figures everywhere on the dashboard.
 */
export function useWeekAttendance(enabled: boolean, anchorIso?: string) {
  const days = useMemo(() => getWeekDays(5, anchorIso), [anchorIso]);
  const weekKey = days[0]?.iso ?? "";
  const [state, setState] = useState<(WeekData & { key: string; error: string | null }) | null>(
    null,
  );

  useEffect(() => {
    if (!enabled || !weekKey) return;
    let cancelled = false;

    loadWeek(weekKey)
      .then((value) => {
        if (!cancelled) setState({ ...value, key: weekKey, error: null });
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setState({
            counts: {},
            totalEmployees: 0,
            key: weekKey,
            error: toUserFacingFetchError(err),
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [enabled, weekKey]);

  const ready = state?.key === weekKey;
  return {
    days,
    counts: ready ? state.counts : ({} as Record<string, WeekDayCounts>),
    totalEmployees: ready ? state.totalEmployees : 0,
    loading: enabled && !ready,
    error: ready ? state.error : null,
  };
}
