"use client";

import { Users } from "lucide-react";
import { DashboardPanel, DashboardPanelEmpty } from "@/components/dashboard/dashboard-panel";
import type { WeekDay } from "@/components/dashboard/week-utils";
import type { WeekDayCounts } from "@/hooks/use-week-attendance";
import { cn } from "@/lib/utils";

const LEGEND = [
  { label: "Present", className: "bg-[#2563eb]" },
  { label: "On leave", className: "bg-orange-400" },
  { label: "Absent", className: "bg-rose-400" },
];

/** HR / Admin: who was present, on leave or absent on each weekday of the current week. */
export function AttendanceWeekCard({
  days,
  counts,
  loading,
  error,
  totalEmployees,
  holidayDates,
  todayAbsent,
  className,
}: {
  days: WeekDay[];
  counts: Record<string, WeekDayCounts>;
  loading: boolean;
  error: string | null;
  totalEmployees: number;
  holidayDates: Set<string>;
  /** Employees who have not punched in today (from the Absence card). */
  todayAbsent: number;
  className?: string;
}) {
  const columns = days.map((day) => {
    const dayCounts = counts[day.iso] ?? { present: 0, onLeave: 0 };
    const isHoliday = holidayDates.has(day.iso);
    const hasData = !day.isFuture && !isHoliday;
    const known = dayCounts.present + dayCounts.onLeave;
    // Today: absence = employees still missing a punch-in; past days: everyone unaccounted for.
    const absent = !hasData ? 0 : day.isToday ? todayAbsent : Math.max(0, totalEmployees - known);
    return { ...day, ...dayCounts, absent, isHoliday, hasData };
  });

  const scale = Math.max(
    1,
    totalEmployees,
    ...columns.map((column) => column.present + column.onLeave + column.absent),
  );
  // const todayColumn = columns.find((column) => column.isToday);

  return (
    <DashboardPanel
      className={className}
      icon={<Users className="size-5" />}
      title="Attendance This Week"
      subtitle="Present, on leave and absent employees per day"
      action={
        <div className="hidden flex-wrap items-center justify-end gap-x-4 gap-y-1 sm:flex">
          {LEGEND.map((item) => (
            <span key={item.label} className="text-ex-muted flex items-center gap-1.5 text-xs">
              <span className={cn("size-2.5 rounded-full", item.className)} aria-hidden />
              {item.label}
            </span>
          ))}
        </div>
      }
    >
      {error && Object.keys(counts).length === 0 ? (
        <DashboardPanelEmpty icon="!" title="Attendance unavailable" description={error} />
      ) : (
        <div className={"flex h-96 flex-col"}>
          {loading ? (
            <div className="flex flex-1 items-end gap-4" aria-busy aria-label="Loading attendance">
              {days.map((day, index) => (
                <div
                  key={day.iso}
                  className="bg-ex-surface w-full animate-pulse rounded-t-lg"
                  style={{ height: `${55 + ((index * 17) % 35)}%` }}
                />
              ))}
            </div>
          ) : (
            <div className="flex flex-1 items-end gap-3 sm:gap-6">
              {columns.map((column) => {
                const pct = (value: number) => `${(value / scale) * 100}%`;
                return (
                  <div key={column.iso} className="flex h-full min-w-0 flex-1 flex-col justify-end">
                    <div
                      className="mx-auto flex w-full max-w-36 flex-1 flex-col-reverse overflow-hidden rounded-t-xl"
                      title={
                        column.hasData
                          ? `${column.label}: ${column.present} present, ${column.onLeave} on leave, ${column.absent} absent`
                          : column.isHoliday
                            ? `${column.label}: holiday`
                            : `${column.label}: no data yet`
                      }
                    >
                      {column.hasData ? (
                        <>
                          <div
                            className="bg-gradient-to-t from-[#2563eb] to-[#0ea5e9] transition-[height] duration-700"
                            style={{ height: pct(column.present) }}
                          />
                          <div
                            className="bg-gradient-to-t from-orange-400 to-amber-300 transition-[height] duration-700"
                            style={{ height: pct(column.onLeave) }}
                          />
                          <div
                            className="bg-rose-400 transition-[height] duration-700"
                            style={{ height: pct(column.absent) }}
                          />
                          <div className="flex-1" />
                        </>
                      ) : (
                        <div className="border-ex-border mt-auto flex h-full items-end justify-center rounded-t-xl border border-dashed pb-2 text-[11px]">
                          <span className="text-ex-muted">{column.isHoliday ? "Holiday" : ""}</span>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="mt-2 flex gap-3 sm:gap-6">
            {columns.map((column) => (
              <div key={column.iso} className="min-w-0 flex-1 text-center">
                <p
                  className={cn(
                    "text-xs",
                    column.isToday ? "text-ex-primary font-semibold" : "text-ex-muted",
                  )}
                >
                  {column.label}
                </p>
                {!loading && column.hasData ? (
                  <p className="text-ex-muted text-[10px] tabular-nums">
                    {column.present}/{column.onLeave}/{column.absent}
                  </p>
                ) : null}
              </div>
            ))}
          </div>
          {/* {todayColumn && !loading ? (
            <p className="text-ex-muted mt-2 text-center text-[11px]">
              Figures under each day: present / on leave / absent
            </p>
          ) : null} */}
        </div>
      )}
    </DashboardPanel>
  );
}
