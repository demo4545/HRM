"use client";

import { CalendarDays } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import {
  DashboardPanel,
  DashboardPanelEmpty,
  DashboardPanelSkeleton,
  DASHBOARD_PANEL_BODY,
} from "@/components/dashboard/dashboard-panel";
import { UpcomingHolidayItem } from "@/components/dashboard/holiday-item";
import { Badge } from "@/components/ui/badge";
import { readResponseJson } from "@/lib/api/read-response-json";
import type { CompanyHoliday } from "@/lib/company-holidays";
import { cn } from "@/lib/utils";

type UpcomingBirthday = {
  id: string;
  employeeName: string;
  /** ISO date (YYYY-MM-DD) of the next birthday. */
  date: string;
  daysUntil: number;
};

type EventFilter = "all" | "holidays" | "birthdays";

const FILTERS: Array<{ id: EventFilter; label: string }> = [
  { id: "all", label: "All" },
  { id: "holidays", label: "Holidays" },
  { id: "birthdays", label: "Birthdays" },
];

type EventEntry =
  | { kind: "holiday"; key: string; date: string; holiday: CompanyHoliday }
  | { kind: "birthday"; key: string; date: string; birthday: UpcomingBirthday };

function birthdayDateParts(isoDate: string): { day: string; month: string } {
  const [year, month, day] = isoDate.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  return {
    day: String(date.getDate()).padStart(2, "0"),
    month: new Intl.DateTimeFormat("en-IN", { month: "short" }).format(date),
  };
}

function daysLabel(daysUntil: number): string {
  if (daysUntil <= 0) return "today";
  if (daysUntil === 1) return "tomorrow";
  return `in ${daysUntil} days`;
}

function BirthdayItem({ birthday }: { birthday: UpcomingBirthday }) {
  const date = birthdayDateParts(birthday.date);

  return (
    <div className="border-ex-border bg-ex-surface/35 flex min-w-0 items-center gap-3 rounded-xl border px-4 py-4">
      <div className="flex size-12 shrink-0 flex-col items-center justify-center rounded-xl border border-pink-300/60 bg-pink-500/12 text-pink-700 dark:border-pink-400/30 dark:text-pink-300">
        <span className="text-base leading-none font-bold">{date.day}</span>
        <span className="mt-1 text-[10px] leading-none font-semibold uppercase">{date.month}</span>
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-ex-primary truncate text-sm font-semibold">{birthday.employeeName}</p>
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="text-ex-muted text-xs">{daysLabel(birthday.daysUntil)}</span>
          <span className="text-ex-muted/50 text-xs">•</span>
          <span className="inline-flex items-center gap-1 text-xs font-medium text-pink-700 dark:text-pink-300">
            <span aria-hidden="true">🎂</span>
            Birthday
          </span>
        </div>
      </div>
    </div>
  );
}

/** Upcoming company holidays and employee birthdays in one scannable list. */
export function UpcomingEventsCard({
  holidays,
  holidaysLoading,
  holidaysUsingFallback,
  className,
}: {
  holidays: CompanyHoliday[];
  holidaysLoading: boolean;
  holidaysUsingFallback: boolean;
  className?: string;
}) {
  const [birthdays, setBirthdays] = useState<UpcomingBirthday[]>([]);
  const [birthdaysLoading, setBirthdaysLoading] = useState(true);
  const [filter, setFilter] = useState<EventFilter>("all");

  useEffect(() => {
    let cancelled = false;

    void fetch("/api/dashboard/upcoming-birthdays", { cache: "no-store" })
      .then(async (response) => {
        const data = await readResponseJson<{
          success?: boolean;
          birthdays?: UpcomingBirthday[];
        }>(response, "fetch");
        if (!response.ok || !data.success) throw new Error("Failed to load birthdays");
        return data.birthdays ?? [];
      })
      .then((list) => {
        if (!cancelled) setBirthdays(list);
      })
      .catch(() => {
        // Birthdays are a bonus: keep showing holidays when they can't be loaded.
        if (!cancelled) setBirthdays([]);
      })
      .finally(() => {
        if (!cancelled) setBirthdaysLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const entries = useMemo<EventEntry[]>(() => {
    const holidayEntries: EventEntry[] = holidays.map((holiday) => ({
      kind: "holiday",
      key: `holiday-${holiday.id}`,
      date: holiday.date,
      holiday,
    }));
    const birthdayEntries: EventEntry[] = birthdays.map((birthday) => ({
      kind: "birthday",
      key: `birthday-${birthday.id}`,
      date: birthday.date,
      birthday,
    }));

    return [...holidayEntries, ...birthdayEntries]
      .filter(
        (entry) =>
          filter === "all" ||
          (filter === "holidays" && entry.kind === "holiday") ||
          (filter === "birthdays" && entry.kind === "birthday"),
      )
      .sort((left, right) => left.date.localeCompare(right.date));
  }, [holidays, birthdays, filter]);

  const loading = holidaysLoading || birthdaysLoading;

  return (
    <DashboardPanel
      className={className}
      icon={<CalendarDays className="size-5" />}
      iconClassName="bg-ex-accent/15 text-ex-accent"
      title="Upcoming Holidays & Birthdays"
      subtitle={
        holidaysUsingFallback
          ? "Showing default holiday list — live holidays could not be loaded"
          : "Company leave days, celebrations and birthdays"
      }
      action={
        loading ? (
          <div className="bg-ex-surface h-6 w-24 animate-pulse rounded-full" />
        ) : (
          <Badge variant="accent" className="whitespace-nowrap">
            {entries.length} upcoming
          </Badge>
        )
      }
    >
      <div className="mb-3 flex flex-wrap gap-1.5" role="tablist" aria-label="Filter events">
        {FILTERS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={filter === item.id}
            onClick={() => setFilter(item.id)}
            className={cn(
              "rounded-full px-3 py-1 text-xs font-medium transition",
              filter === item.id
                ? "bg-ex-secondary/15 text-ex-secondary"
                : "text-ex-muted hover:bg-ex-surface",
            )}
          >
            {item.label}
          </button>
        ))}
      </div>

      {loading ? (
        <DashboardPanelSkeleton rows={4} />
      ) : entries.length === 0 ? (
        <DashboardPanelEmpty
          icon="🎉"
          title="Nothing coming up"
          description="New holidays and birthdays will appear here."
        />
      ) : (
        <div className={cn(DASHBOARD_PANEL_BODY, "space-y-3 overflow-y-auto pr-1")}>
          {entries.map((entry) =>
            entry.kind === "holiday" ? (
              <UpcomingHolidayItem key={entry.key} holiday={entry.holiday} />
            ) : (
              <BirthdayItem key={entry.key} birthday={entry.birthday} />
            ),
          )}
        </div>
      )}
    </DashboardPanel>
  );
}
