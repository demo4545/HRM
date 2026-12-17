"use client";

import { CalendarIcon, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  daysInRange,
  formatDayShort,
  formatRangeLabel,
  FULL_MONTH_NAMES,
  isWeekendIso,
  MAX_RANGE_DAYS,
  monthEndIso,
  monthStartIso,
  parseIsoDate,
  sameRange,
  toIsoDate,
  weekdayOf,
  type DateRange,
} from "@/lib/attendance/date-range";
import { cn } from "@/lib/utils";

const WEEKDAY_HEADERS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"] as const;

type Draft = { start: string; end: string; anchor: string; picking: boolean };

/**
 * Single day or date range picker. Click one day for a single day, or click a second day to make
 * a range. The month arrows (or the month / year selects) let a range run across months.
 * Nothing changes until Apply is pressed.
 */
export function DateRangePicker({
  value,
  defaultValue,
  minDate,
  maxDate,
  maxDays = MAX_RANGE_DAYS,
  onApply,
  disabled = false,
  label = "Date",
  className,
}: {
  value: DateRange;
  /** Range restored by "Reset" (for example, the current month). */
  defaultValue: DateRange;
  /** Earliest / latest selectable day (ISO). */
  minDate: string;
  maxDate: string;
  maxDays?: number;
  onApply: (range: DateRange) => void;
  disabled?: boolean;
  label?: string;
  className?: string;
}) {
  const autoId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Draft>({
    start: value.start,
    end: value.end,
    anchor: value.start,
    picking: false,
  });
  const [view, setView] = useState(() => {
    const parts = parseIsoDate(value.start);
    return { year: parts?.year ?? new Date().getFullYear(), month: parts?.month ?? 0 };
  });
  const [notice, setNotice] = useState<string | null>(null);

  const minParts = parseIsoDate(minDate);
  const maxParts = parseIsoDate(maxDate);
  const minYear = minParts?.year ?? 2020;
  const maxYear = maxParts?.year ?? new Date().getFullYear();

  function openPicker() {
    const parts = parseIsoDate(value.start);
    setDraft({ start: value.start, end: value.end, anchor: value.start, picking: false });
    setView({ year: parts?.year ?? minYear, month: parts?.month ?? 0 });
    setNotice(null);
    setOpen(true);
  }

  function closePicker(returnFocus = false) {
    setOpen(false);
    if (returnFocus) triggerRef.current?.focus();
  }

  useEffect(() => {
    if (!open) return;

    function onPointerDown(event: MouseEvent | TouchEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      setOpen(false);
      triggerRef.current?.focus();
    }

    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("touchstart", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("touchstart", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const cells = useMemo(() => {
    const firstIso = monthStartIso(view.year, view.month);
    const leading = (weekdayOf(firstIso) + 6) % 7; // Monday first
    const lastDay = parseIsoDate(monthEndIso(view.year, view.month))?.day ?? 30;
    return {
      leading,
      days: Array.from({ length: lastDay }, (_, index) =>
        toIsoDate(view.year, view.month, index + 1),
      ),
    };
  }, [view.month, view.year]);

  const viewMonthStartIso = monthStartIso(view.year, view.month);
  const canGoPrev = viewMonthStartIso > monthStartIso(minParts?.year ?? 2020, minParts?.month ?? 0);
  const canGoNext = monthEndIso(view.year, view.month) < maxDate;

  function moveMonth(delta: number) {
    setView((current) => {
      const total = current.year * 12 + current.month + delta;
      return { year: Math.floor(total / 12), month: ((total % 12) + 12) % 12 };
    });
  }

  function pickDay(iso: string) {
    if (iso < minDate || iso > maxDate) return;

    if (!draft.picking) {
      setDraft({ start: iso, end: iso, anchor: iso, picking: true });
      setNotice(null);
      return;
    }

    const start = iso < draft.anchor ? iso : draft.anchor;
    const end = iso < draft.anchor ? draft.anchor : iso;
    if (daysInRange(start, end) > maxDays) {
      setNotice(`Pick a range of up to ${maxDays} days (about 12 months).`);
      return;
    }
    setDraft({ start, end, anchor: draft.anchor, picking: false });
    setNotice(null);
  }

  function apply() {
    onApply({ start: draft.start, end: draft.end });
    closePicker(true);
  }

  function reset() {
    onApply(defaultValue);
    closePicker(true);
  }

  const draftRange: DateRange = { start: draft.start, end: draft.end };
  const draftDays = daysInRange(draft.start, draft.end);
  const years = Array.from({ length: maxYear - minYear + 1 }, (_, index) => maxYear - index);
  const isDefault = sameRange(value, defaultValue);

  return (
    <div ref={rootRef} className={cn("relative min-w-[210px]", className)}>
      <label htmlFor={autoId} className="text-ex-muted mb-1 block text-xs font-medium">
        {label}
      </label>
      <button
        ref={triggerRef}
        id={autoId}
        type="button"
        disabled={disabled}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => (open ? closePicker() : openPicker())}
        className="border-ex-border bg-ex-bg text-ex-primary focus-visible:ring-ex-ring dark:bg-ex-surface flex h-10 w-full items-center justify-between gap-3 rounded-lg border px-3 text-sm focus-visible:ring-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50"
      >
        <span className="flex min-w-0 items-center gap-2">
          <CalendarIcon className="text-ex-muted size-4 shrink-0" aria-hidden />
          <span className="truncate">{formatRangeLabel(value)}</span>
        </span>
        <ChevronDown
          className={cn("text-ex-muted size-4 shrink-0 transition", open && "rotate-180")}
          aria-hidden
        />
      </button>

      {open ? (
        <div
          role="dialog"
          aria-label="Choose dates"
          className="border-ex-border bg-ex-elevated/95 absolute top-full left-0 z-30 mt-2 w-[334px] max-w-[calc(100vw-2rem)] rounded-2xl border p-3.5 shadow-xl backdrop-blur-xl"
        >
          <div className="mb-2 flex items-center justify-between gap-2">
            <button
              type="button"
              aria-label="Previous month"
              disabled={!canGoPrev}
              onClick={() => moveMonth(-1)}
              className="border-ex-border text-ex-primary hover:bg-ex-surface flex size-8 items-center justify-center rounded-lg border transition disabled:cursor-not-allowed disabled:opacity-35"
            >
              <ChevronLeft className="size-4" aria-hidden />
            </button>
            <div className="flex items-center gap-1">
              <select
                aria-label="Month"
                value={view.month}
                onChange={(event) =>
                  setView((current) => ({ ...current, month: Number(event.target.value) }))
                }
                className="text-ex-primary hover:bg-ex-surface focus-visible:ring-ex-ring rounded-md bg-transparent px-1.5 py-1 text-sm font-semibold focus-visible:ring-2 focus-visible:outline-none"
              >
                {FULL_MONTH_NAMES.map((name, index) => (
                  <option key={name} value={index}>
                    {name}
                  </option>
                ))}
              </select>
              <select
                aria-label="Year"
                value={view.year}
                onChange={(event) =>
                  setView((current) => ({ ...current, year: Number(event.target.value) }))
                }
                className="text-ex-primary hover:bg-ex-surface focus-visible:ring-ex-ring rounded-md bg-transparent px-1.5 py-1 text-sm font-semibold focus-visible:ring-2 focus-visible:outline-none"
              >
                {years.map((year) => (
                  <option key={year} value={year}>
                    {year}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              aria-label="Next month"
              disabled={!canGoNext}
              onClick={() => moveMonth(1)}
              className="border-ex-border text-ex-primary hover:bg-ex-surface flex size-8 items-center justify-center rounded-lg border transition disabled:cursor-not-allowed disabled:opacity-35"
            >
              <ChevronRight className="size-4" aria-hidden />
            </button>
          </div>

          <div className="grid grid-cols-7 text-center">
            {WEEKDAY_HEADERS.map((day) => (
              <span key={day} className="text-ex-muted py-1 text-[11px] font-semibold">
                {day}
              </span>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-y-0.5 text-center">
            {Array.from({ length: cells.leading }, (_, index) => (
              <span key={`blank-${index}`} aria-hidden />
            ))}
            {cells.days.map((iso) => {
              const inRange = iso >= draft.start && iso <= draft.end;
              const isStart = iso === draft.start;
              const isEnd = iso === draft.end;
              const blocked = iso < minDate || iso > maxDate;
              const dayNumber = parseIsoDate(iso)?.day ?? 0;
              return (
                <button
                  key={iso}
                  type="button"
                  disabled={blocked}
                  onClick={() => pickDay(iso)}
                  aria-label={formatDayShort(iso)}
                  aria-pressed={inRange}
                  className={cn(
                    "focus-visible:ring-ex-ring h-9 text-sm transition focus-visible:z-10 focus-visible:ring-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-30",
                    !inRange && "hover:bg-ex-surface rounded-lg",
                    !inRange && isWeekendIso(iso) && "text-ex-muted",
                    iso === maxDate && !inRange && "ring-ex-secondary ring-1 ring-inset",
                    inRange && "bg-ex-secondary/15 text-ex-primary",
                    (isStart || isEnd) &&
                      "bg-gradient-to-br from-[#2563eb] to-[#0369a1] font-bold text-white",
                    isStart && !isEnd && "rounded-l-lg",
                    isEnd && !isStart && "rounded-r-lg",
                    isStart && isEnd && "rounded-lg",
                  )}
                >
                  {dayNumber}
                </button>
              );
            })}
          </div>

          <p className="text-ex-primary mt-3 text-sm font-semibold">
            {formatRangeLabel(draftRange)} · {draftDays} day{draftDays === 1 ? "" : "s"}
          </p>
          <p
            className={cn(
              "mt-0.5 text-xs",
              notice ? "text-rose-600 dark:text-rose-400" : "text-ex-muted",
            )}
            role={notice ? "alert" : undefined}
          >
            {notice ??
              (draft.picking
                ? "Now click an end date, or press Apply for this single day."
                : "Click a day, then a second day for a range.")}
          </p>

          <div className="mt-3 flex items-center justify-between gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={reset}
              disabled={isDefault && !draft.picking && sameRange(draftRange, defaultValue)}
            >
              Reset to this month
            </Button>
            <Button type="button" size="sm" onClick={apply}>
              Apply
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
