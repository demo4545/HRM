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

const EMPTY_COUNTS: WeekDayCounts = {
  present: 0,
  onLeave: 0,
  absent: 0,
  evaluated: false,
  nonWorking: null,
};

function shortDate(iso: string): string {
  const [year, month, day] = iso.split("-").map(Number);
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" }).format(
    new Date(year, month - 1, day),
  );
}

/**
 * HR / Admin: present, on-leave and absent employees for each weekday of the selected week.
 * Clicking a day selects it in the Who's Out card, so both cards always describe the same date.
 */
export function AttendanceWeekCard({
  days,
  counts,
  loading,
  error,
  totalEmployees,
  selectedDate,
  onSelectDate,
  className,
}: {
  days: WeekDay[];
  counts: Record<string, WeekDayCounts>;
  loading: boolean;
  error: string | null;
  totalEmployees: number;
  /** The date shown in the Who's Out card. */
  selectedDate: string;
  onSelectDate: (iso: string) => void;
  className?: string;
}) {
  const columns = days.map((day) => {
    const dayCounts = counts[day.iso] ?? EMPTY_COUNTS;
    // Future days can still show approved leave that is already booked.
    const hasBars = dayCounts.evaluated || dayCounts.onLeave > 0;
    return { ...day, ...dayCounts, hasBars, selected: day.iso === selectedDate };
  });

  const scale = Math.max(
    1,
    totalEmployees,
    ...columns.map((column) => column.present + column.onLeave + column.absent),
  );

  const selectedColumn = columns.find((column) => column.selected);
  const subtitle =
    selectedColumn && !loading && selectedColumn.hasBars
      ? `${selectedColumn.label} ${shortDate(selectedColumn.iso)} · ${selectedColumn.present} present · ${selectedColumn.onLeave} on leave · ${selectedColumn.absent} absent`
      : "Present, on leave and absent employees per day";

  return (
    <DashboardPanel
      className={className}
      icon={<Users className="size-5" />}
      title="Attendance This Week"
      subtitle={subtitle}
      action={
        <div className="hidden flex-wrap items-center justify-end gap-x-4 gap-y-1 sm:flex">
          {LEGEND.map((item) => (
            <span key={item.label} className="text-ex-muted flex items-center gap-1.5 text-sm">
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
                  <button
                    key={column.iso}
                    type="button"
                    onClick={() => onSelectDate(column.iso)}
                    aria-pressed={column.selected}
                    aria-label={`${column.label} ${shortDate(column.iso)}: show who is out`}
                    className={cn(
                      "flex h-full min-w-0 flex-1 cursor-pointer flex-col justify-end rounded-xl px-1 pt-1 transition",
                      "hover:bg-ex-secondary/8 focus-visible:ring-ex-ring focus-visible:ring-2 focus-visible:outline-none",
                      column.selected && "bg-ex-secondary/10 ring-ex-secondary/30 ring-1",
                    )}
                  >
                    <div
                      className="mx-auto flex w-full max-w-36 flex-1 flex-col-reverse overflow-hidden rounded-t-xl"
                      title={
                        column.hasBars
                          ? `${column.label}: ${column.present} present, ${column.onLeave} on leave, ${column.absent} absent`
                          : column.nonWorking
                            ? `${column.label}: ${column.nonWorking === "holiday" ? "office closed" : "weekend"}`
                            : `${column.label}: no data yet`
                      }
                    >
                      {column.hasBars ? (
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
                          <span className="text-ex-muted">
                            {column.nonWorking === "holiday"
                              ? "Holiday"
                              : column.nonWorking === "weekend"
                                ? "Weekend"
                                : ""}
                          </span>
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          <div className="mt-2 flex gap-3 sm:gap-6">
            {columns.map((column) => (
              <div key={column.iso} className="min-w-0 flex-1 text-center">
                <p
                  className={cn(
                    "text-base",
                    column.isToday || column.selected
                      ? "text-ex-primary font-semibold"
                      : "text-ex-muted",
                  )}
                >
                  {column.label} <span className="font-normal">{shortDate(column.iso)}</span>
                </p>
              </div>
            ))}
          </div>
        </div>
      )}
    </DashboardPanel>
  );
}
