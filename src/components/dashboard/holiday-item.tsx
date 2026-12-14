import { CalendarDays, Sparkles } from "lucide-react";
import type { ReactNode } from "react";

import type { CompanyHoliday } from "@/lib/company-holidays";
import { cn } from "@/lib/utils";

export function holidayDateParts(holiday: CompanyHoliday): {
  day: string;
  weekday: string;
  month: string;
  monthIndex: number;
} {
  const date = new Date(`${holiday.date}T00:00:00`);
  return {
    day: String(date.getDate()).padStart(2, "0"),
    weekday: new Intl.DateTimeFormat("en-IN", { weekday: "short" }).format(date),
    month: new Intl.DateTimeFormat("en-IN", { month: "short" }).format(date),
    monthIndex: date.getMonth(),
  };
}

function holidayTypeIcon(name: string, isLeave: boolean): ReactNode {
  const normalized = name.trim().toLowerCase();

  if (normalized.includes("makar sankranti")) {
    return <span aria-hidden="true">🪁</span>;
  }
  if (normalized.includes("republic day")) {
    return <span aria-hidden="true">🇮🇳</span>;
  }
  if (normalized.includes("holi")) {
    return <span aria-hidden="true">🎨</span>;
  }
  if (normalized.includes("dhuleti")) {
    return <span aria-hidden="true">🌈</span>;
  }
  if (normalized.includes("independence day")) {
    return <span aria-hidden="true">🇮🇳</span>;
  }
  if (normalized.includes("raksha bandhan")) {
    return <span aria-hidden="true">🪢</span>;
  }
  if (normalized.includes("janmashtami")) {
    return <span aria-hidden="true">🏺</span>;
  }
  if (normalized.includes("ganesh chaturthi")) {
    return <span aria-hidden="true">🐘</span>;
  }
  if (normalized.includes("dussehra") || normalized.includes("vijaya dashami")) {
    return <span aria-hidden="true">🏹</span>;
  }
  if (normalized.includes("diwali")) {
    return <span aria-hidden="true">🪔</span>;
  }
  if (normalized.includes("new year")) {
    return <span aria-hidden="true">🎉</span>;
  }
  if (normalized.includes("bhai dooj")) {
    return <span aria-hidden="true">🧿</span>;
  }
  if (normalized.includes("christmas")) {
    return <span aria-hidden="true">🎄</span>;
  }

  return isLeave ? <CalendarDays className="size-3" /> : <Sparkles className="size-3" />;
}

export function UpcomingHolidayItem({
  holiday,
  // className,
}: {
  holiday: CompanyHoliday;
  className?: string;
}) {
  const date = holidayDateParts(holiday);
  const isLeave = holiday.type === "leave";

  return (
    <div className="border-ex-border bg-ex-surface/35 group flex min-w-0 items-center gap-3 rounded-xl border px-4 py-4">
      <div
        className={cn(
          "flex size-12 shrink-0 flex-col items-center justify-center rounded-xl",
          isLeave
            ? "border-ex-chip-info-border bg-ex-chip-info-bg text-ex-chip-info-fg"
            : "border-ex-chip-accent-border bg-ex-chip-accent-bg text-ex-chip-accent-fg",
        )}
      >
        <span className="text-base leading-none font-bold">{date.day}</span>
        <span className="mt-1 text-[10px] leading-none font-semibold uppercase">{date.month}</span>
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-ex-primary truncate text-sm font-semibold">{holiday.name}</p>
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="text-ex-muted text-xs">{date.weekday}</span>
          <span className="text-ex-muted/50 text-xs">•</span>
          <span
            className={cn(
              "inline-flex items-center gap-1 text-xs font-medium",
              isLeave ? "text-ex-chip-info-fg" : "text-ex-chip-accent-fg",
            )}
          >
            {holidayTypeIcon(holiday.name, isLeave)}
            {isLeave ? "Leave" : "Celebration"}
          </span>
        </div>
      </div>
    </div>
  );
}
