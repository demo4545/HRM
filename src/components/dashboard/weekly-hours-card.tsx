"use client";

import { BarChart3, CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  DashboardPanel,
  DashboardPanelEmpty,
  DASHBOARD_PANEL_BODY,
} from "@/components/dashboard/dashboard-panel";
import { formatWeekRange, getWeekDays, monthsCovered } from "@/components/dashboard/week-utils";
import { useTodayAttendance } from "@/hooks/use-today-attendance";
import { readResponseJson } from "@/lib/api/read-response-json";
import { toUserFacingFetchError } from "@/lib/api/user-facing-error";
import { IDEAL_WORKING_HOURS } from "@/lib/attendance/constants";
import { formatIsoDate, normalizeSheetDate, parseDurationToMs } from "@/lib/attendance/time";
import { cn } from "@/lib/utils";

const HOUR_MS = 60 * 60 * 1000;

type HistoryRecord = {
  date: string;
  workingHours: string;
};

function formatHours(ms: number): string {
  return `${(ms / HOUR_MS).toFixed(1)}h`;
}

/** Shifts an ISO date by whole days without time-zone surprises. */
function shiftIsoDate(iso: string, days: number): string {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

/**
 * Employee dashboard: hours worked on each day of a week (Mon–Sun).
 * Defaults to the current week; the picker lets the employee look at any earlier week.
 */
export function WeeklyHoursCard({
  className,
  closedDates,
}: {
  className?: string;
  /** Office-closed company holidays (ISO dates), shown as "Off" like weekends. */
  closedDates?: Set<string>;
}) {
  const { liveWorkedMs } = useTodayAttendance();
  const todayIso = formatIsoDate();
  const [anchorIso, setAnchorIso] = useState(todayIso);
  const days = useMemo(() => getWeekDays(7, anchorIso), [anchorIso]);
  const isCurrentWeek = days.some((day) => day.isToday);

  const [workedByDate, setWorkedByDate] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // Finished months never change, so they are fetched once per visit.
  const pastMonthCache = useRef(new Map<string, Record<string, number>>());

  const loadMonth = useCallback(async (year: number, month: number) => {
    const now = new Date();
    const isPastMonth =
      year < now.getFullYear() || (year === now.getFullYear() && month < now.getMonth());
    const key = `${year}-${month}`;
    const cached = isPastMonth ? pastMonthCache.current.get(key) : undefined;
    if (cached) return cached;

    const response = await fetch(`/api/attendance?year=${year}&month=${month}`, {
      cache: "no-store",
    });
    const data = await readResponseJson<{
      success?: boolean;
      message?: string;
      records?: HistoryRecord[];
    }>(response, "fetch");
    if (!response.ok || !data.success) {
      throw new Error(data.message ?? "Failed to load weekly hours");
    }

    const result: Record<string, number> = {};
    for (const record of data.records ?? []) {
      const iso = normalizeSheetDate(record.date);
      if (iso) result[iso] = Math.max(0, parseDurationToMs(record.workingHours ?? ""));
    }
    if (isPastMonth) pastMonthCache.current.set(key, result);
    return result;
  }, []);

  useEffect(() => {
    let cancelled = false;

    void Promise.all(monthsCovered(days).map(({ year, month }) => loadMonth(year, month)))
      .then((groups) => {
        if (cancelled) return;
        setWorkedByDate(Object.assign({}, ...groups));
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
  }, [days, loadMonth]);

  const goalMs = IDEAL_WORKING_HOURS * HOUR_MS;
  const bars = days.map((day) => {
    // Today uses the live timer so the bar grows while the employee is punched in.
    const ms = day.isToday
      ? Math.max(liveWorkedMs, workedByDate[day.iso] ?? 0)
      : (workedByDate[day.iso] ?? 0);
    const isOff = (day.isWeekend || closedDates?.has(day.iso)) && ms === 0;
    return { ...day, ms, isOff };
  });
  const scaleMs = Math.max(goalMs * 1.15, ...bars.map((bar) => bar.ms));
  const totalMs = bars.reduce((sum, bar) => sum + bar.ms, 0);
  const rangeLabel = formatWeekRange(days);

  const selectAnchor = (iso: string) => {
    if (iso === anchorIso) return;
    setLoading(true);
    setAnchorIso(iso);
  };

  const goToWeek = (iso: string) => {
    if (!iso) return;
    selectAnchor(iso > todayIso ? todayIso : iso);
  };

  return (
    <DashboardPanel
      className={className}
      icon={<BarChart3 className="size-5" />}
      title={isCurrentWeek ? "This Week" : `Week of ${rangeLabel}`}
      subtitle={`Hours worked · goal ${IDEAL_WORKING_HOURS}h per day`}
      action={
        <div className="flex flex-col items-end gap-1.5">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => goToWeek(shiftIsoDate(days[0].iso, -7))}
              className="border-ex-border bg-ex-elevated/70 text-ex-primary hover:bg-ex-elevated focus-visible:ring-ex-ring inline-flex size-8 items-center justify-center rounded-lg border transition focus-visible:ring-2 focus-visible:outline-none"
              aria-label="Previous week"
            >
              <ChevronLeft className="size-4" aria-hidden />
            </button>

            <label className="border-ex-border bg-ex-elevated/70 text-ex-primary hover:bg-ex-elevated focus-within:ring-ex-ring relative inline-flex h-8 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm font-medium transition focus-within:ring-2">
              <CalendarDays className="text-ex-secondary size-4" aria-hidden />
              <span className="whitespace-nowrap tabular-nums">{rangeLabel}</span>
              <input
                type="date"
                value={anchorIso}
                max={todayIso}
                onChange={(event) => goToWeek(event.target.value)}
                className="absolute inset-0 size-full cursor-pointer opacity-0"
                aria-label="Choose a date to view that week"
              />
            </label>

            <button
              type="button"
              onClick={() => goToWeek(shiftIsoDate(days[0].iso, 7))}
              disabled={isCurrentWeek}
              className="border-ex-border bg-ex-elevated/70 text-ex-primary hover:bg-ex-elevated focus-visible:ring-ex-ring inline-flex size-8 items-center justify-center rounded-lg border transition focus-visible:ring-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40"
              aria-label="Next week"
            >
              <ChevronRight className="size-4" aria-hidden />
            </button>

            {!isCurrentWeek ? (
              <button
                type="button"
                onClick={() => selectAnchor(todayIso)}
                className="text-ex-secondary ml-1 text-sm font-semibold hover:underline"
              >
                This week
              </button>
            ) : null}
          </div>

          {loading ? (
            <div className="bg-ex-surface h-5 w-20 animate-pulse rounded-full" />
          ) : (
            <span className="text-ex-primary text-sm font-semibold tabular-nums">
              {formatHours(totalMs)} <span className="text-ex-muted font-normal">total</span>
            </span>
          )}
        </div>
      }
    >
      {error && totalMs === 0 ? (
        <DashboardPanelEmpty icon="!" title="Weekly hours unavailable" description={error} />
      ) : (
        <div className={cn(DASHBOARD_PANEL_BODY, "relative flex flex-col")}>
          <div className="relative flex flex-1 items-end gap-2 sm:gap-4">
            <div
              className="border-ex-border pointer-events-none absolute inset-x-0 border-t border-dashed"
              style={{ bottom: `${(goalMs / scaleMs) * 100}%` }}
              aria-hidden
            >
              <span className="text-ex-muted bg-ex-elevated/80 absolute -top-2.5 right-0 rounded px-1 text-[10px]">
                {IDEAL_WORKING_HOURS}h goal
              </span>
            </div>
            {bars.map((bar) => {
              const heightPct = loading
                ? 0
                : Math.max(bar.ms > 0 ? 4 : 0, (bar.ms / scaleMs) * 100);
              return (
                <div key={bar.iso} className="flex h-full min-w-0 flex-1 flex-col justify-end">
                  <div className="flex flex-1 items-end">
                    <div
                      className={cn(
                        "w-full rounded-t-lg transition-[height] duration-700 ease-out",
                        bar.ms === 0 && "bg-ex-border h-1 rounded-full",
                        bar.ms > 0 &&
                          (bar.isToday
                            ? "bg-gradient-to-t from-orange-400 to-amber-300"
                            : "bg-gradient-to-t from-[#2563eb] to-[#0ea5e9]"),
                      )}
                      style={bar.ms > 0 ? { height: `${heightPct}%` } : undefined}
                      title={`${bar.label}: ${bar.isOff ? "Off" : formatHours(bar.ms)}`}
                    />
                  </div>
                </div>
              );
            })}
          </div>
          <div className="mt-2 flex gap-2 sm:gap-4">
            {bars.map((bar) => (
              <p
                key={bar.iso}
                className={cn(
                  "min-w-0 flex-1 text-center text-xs",
                  bar.isToday ? "text-ex-primary font-semibold" : "text-ex-muted",
                )}
              >
                {bar.label}
              </p>
            ))}
          </div>
        </div>
      )}
    </DashboardPanel>
  );
}
