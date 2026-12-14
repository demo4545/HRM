"use client";

import {
  Coffee,
  Loader2,
  LogIn,
  LogOut,
  PartyPopper,
  Sparkles,
  Sun,
  Timer,
  TrendingUp,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  IDEAL_BREAK_HOURS,
  IDEAL_WORKING_HOURS,
  isHalfDayWorkMode,
} from "@/lib/attendance/constants";
import { formatDuration, formatDurationHms, parseDurationToMs } from "@/lib/attendance/time";
import type { TodayAttendance } from "@/lib/attendance/client";
import { cn } from "@/lib/utils";

export function PunchDeskSkeleton() {
  return (
    <div
      className="border-ex-border bg-ex-elevated overflow-hidden rounded-2xl border shadow-sm dark:shadow-none"
      aria-busy
      aria-live="polite"
      aria-label="Loading punch desk"
    >
      <div className="relative bg-[#f5f8fe] px-6 pt-6 pb-8 sm:px-8 sm:pt-8 dark:bg-[#0a1020]">
        <div className="relative flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-3">
            <Skeleton className="h-4 w-40 rounded-md" />
            <div className="flex items-start gap-3">
              <Skeleton className="size-12 shrink-0 rounded-2xl" />
              <div className="space-y-2 pt-0.5">
                <Skeleton className="h-7 w-48 rounded-md sm:w-56" />
                <Skeleton className="h-4 w-64 max-w-full rounded-md sm:w-80" />
              </div>
            </div>
            <Skeleton className="h-6 w-36 rounded-full" />
          </div>
          <div className="flex flex-col items-center gap-3 lg:w-48">
            <Skeleton className="size-40 rounded-full" />
            <Skeleton className="h-3 w-20 rounded-md" />
          </div>
        </div>
      </div>

      <div className="border-ex-border bg-ex-elevated space-y-4 border-t p-4 sm:p-6">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <div
              key={index}
              className="border-ex-border bg-ex-surface/60 space-y-2 rounded-xl border px-3 py-3"
            >
              <Skeleton className="h-3 w-16 rounded-md" />
              <Skeleton className="h-5 w-20 rounded-md" />
            </div>
          ))}
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Skeleton className="h-11 w-full rounded-lg sm:max-w-xs" />
          <Skeleton className="h-9 w-36 rounded-lg sm:ml-auto" />
        </div>
      </div>
    </div>
  );
}

type PunchPhase = "idle" | "working" | "break" | "done";
type HeroTheme = "blue" | "peach" | "teal";

/** Sapphire and Peach palette for the hero banner. */
const heroThemes: Record<
  HeroTheme,
  {
    strip: string;
    bar: string;
    tile: string;
    tileShadow: string;
    timerText: string;
    dot: string;
    blobA: string;
    blobB: string;
  }
> = {
  blue: {
    strip: "from-[#2563eb] to-[#0ea5e9]",
    bar: "from-[#2563eb] to-[#0ea5e9]",
    tile: "from-[#2563eb] to-[#0ea5e9]",
    tileShadow: "shadow-[#2563eb]/30",
    timerText: "text-[#1d4ed8] dark:text-sky-300",
    dot: "bg-[#2563eb]",
    blobA: "bg-[#bae6fd]/70 dark:bg-sky-500/15",
    blobB: "bg-[#fed7aa]/60 dark:bg-orange-400/10",
  },
  peach: {
    strip: "from-orange-400 to-amber-300",
    bar: "from-orange-400 to-amber-300",
    tile: "from-orange-400 to-amber-400",
    tileShadow: "shadow-orange-400/30",
    timerText: "text-[#9a3412] dark:text-orange-300",
    dot: "bg-orange-500",
    blobA: "bg-[#fed7aa]/70 dark:bg-orange-400/15",
    blobB: "bg-[#fecdd3]/60 dark:bg-rose-400/10",
  },
  teal: {
    strip: "from-teal-500 to-[#2dd4bf]",
    bar: "from-[#0d9488] to-[#5eead4]",
    tile: "from-teal-500 to-emerald-400",
    tileShadow: "shadow-teal-500/30",
    timerText: "text-[#115e59] dark:text-teal-300",
    dot: "bg-teal-500",
    blobA: "bg-[#99f6e4]/60 dark:bg-teal-400/15",
    blobB: "bg-[#bae6fd]/60 dark:bg-sky-500/10",
  },
};

function formatClock(date: Date): string {
  return date
    .toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true })
    .toLowerCase();
}
type DayOutcome = "short" | "overtime" | "complete";

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function getPhase(
  today: TodayAttendance | null,
  hasPunchedIn: boolean,
  hasPunchedOut: boolean,
  onBreak: boolean,
): PunchPhase {
  if (hasPunchedOut) return "done";
  if (onBreak) return "break";
  if (hasPunchedIn) return "working";
  return "idle";
}

const phaseConfig: Record<
  PunchPhase,
  {
    title: string;
    subtitle: string;
    gradient: string;
    theme: HeroTheme;
    icon: typeof Sun;
    iconClass: string;
  }
> = {
  idle: {
    title: "Ready when you are",
    subtitle: "Tap below to start your day — we’ll track your hours automatically.",
    gradient:
      "from-teal-500/15 via-emerald-500/10 to-transparent dark:from-teal-400/20 dark:via-emerald-500/10",
    theme: "blue",
    icon: Sun,
    iconClass: "text-amber-500 dark:text-amber-400",
  },
  working: {
    title: "You’re on the clock",
    subtitle: "Stay focused — your live timer is running below.",
    gradient: "from-teal-500/20 via-cyan-500/10 to-transparent dark:from-teal-400/25",
    theme: "blue",
    icon: Sparkles,
    iconClass: "text-ex-secondary",
  },
  break: {
    title: "Enjoy your break",
    subtitle: "Timer is paused. Hit “Back to work” when you’re ready.",
    gradient: "from-amber-500/15 via-orange-500/10 to-transparent dark:from-amber-400/20",
    theme: "peach",
    icon: Coffee,
    iconClass: "text-amber-600 dark:text-amber-400",
  },
  done: {
    title: "Day complete",
    subtitle: "Great work today — see you tomorrow!",
    gradient: "from-emerald-500/15 via-teal-500/10 to-transparent dark:from-emerald-400/20",
    theme: "teal",
    icon: PartyPopper,
    iconClass: "text-emerald-600 dark:text-emerald-400",
  },
};

const doneOutcomeConfig: Record<
  DayOutcome,
  {
    title: string;
    subtitle: string;
    gradient: string;
    theme: HeroTheme;
    icon: typeof Sun;
    iconClass: string;
    totalBorder: string;
  }
> = {
  short: {
    title: "Left early today",
    subtitle: "You punched out before completing your 8-hour work target.",
    gradient: "from-amber-500/15 via-orange-500/10 to-transparent dark:from-amber-400/20",
    theme: "peach",
    icon: LogOut,
    iconClass: "text-amber-600 dark:text-amber-400",
    totalBorder: "border-amber-300/60 dark:border-amber-700/50",
  },
  overtime: {
    title: "Day complete — overtime",
    subtitle: "You went beyond your 8-hour work target today. Nice effort!",
    gradient: "from-emerald-500/15 via-teal-500/10 to-transparent dark:from-emerald-400/20",
    theme: "teal",
    icon: TrendingUp,
    iconClass: "text-emerald-600 dark:text-emerald-400",
    totalBorder: "border-emerald-300/50 dark:border-emerald-700/40",
  },
  complete: {
    title: "Day complete",
    subtitle: "Great work today — see you tomorrow!",
    gradient: "from-emerald-500/15 via-teal-500/10 to-transparent dark:from-emerald-400/20",
    theme: "teal",
    icon: PartyPopper,
    iconClass: "text-emerald-600 dark:text-emerald-400",
    totalBorder: "border-ex-border",
  },
};

function getDayOutcome(today: TodayAttendance | null): DayOutcome | null {
  if (!today?.hasPunchedOut) return null;
  if (today.status === "Short Hours") return "short";
  if (today.status === "Overtime") return "overtime";
  return "complete";
}

/** Shortfall amount from stored overtime field (e.g. `-30m` → `30m`). */
function parseShortfallAmount(overtime: string | undefined): string | null {
  if (!overtime?.startsWith("-")) return null;
  const amount = overtime.slice(1).trim();
  return amount || null;
}

function statusBadgeVariant(status: string) {
  if (status === "Completed" || status === "Overtime") return "success" as const;
  if (status === "Short Hours") return "warning" as const;
  return "default" as const;
}

function StatPill({
  label,
  value,
  highlight,
  tone,
}: {
  label: string;
  value: string;
  highlight?: boolean;
  tone?: "default" | "warning" | "success" | "pending" | "info";
}) {
  return (
    <div
      className={cn(
        "rounded-xl border px-3 py-2.5 text-center transition",
        tone === "warning" && "border-ex-chip-warning-border bg-ex-chip-warning-bg",
        tone === "success" && "border-ex-chip-success-border bg-ex-chip-success-bg",
        tone === "pending" && "border-ex-border bg-ex-elevated",
        tone === "info" && "border-ex-chip-info-border bg-ex-chip-info-bg",
        (!tone || tone === "default") &&
          (highlight
            ? "border-ex-secondary/30 bg-ex-secondary/10"
            : "border-ex-border bg-ex-elevated/80"),
      )}
    >
      <p className="text-ex-muted text-[10px] font-semibold tracking-wider uppercase">{label}</p>
      <p
        className={cn(
          "mt-0.5 text-sm font-semibold tabular-nums",
          tone === "warning" && "text-ex-chip-warning-fg",
          tone === "success" && "text-ex-chip-success-fg",
          tone === "pending" && "text-ex-primary",
          tone === "info" && "text-ex-chip-info-fg",
          !tone || tone === "default" ? "text-ex-primary" : "",
        )}
      >
        {value || "—"}
      </p>
    </div>
  );
}

export function PunchDesk({
  userName,
  today,
  loading,
  acting,
  actingAction,
  liveWorkedMs,
  liveBreakSessionMs = 0,
  liveBreakUsedMs,
  onPunchIn,
  onPunchOut,
  onBreakStart,
  onBreakEnd,
  onRequestCorrection,
}: {
  userName?: string;
  today: TodayAttendance | null;
  loading: boolean;
  acting: boolean;
  actingAction: "punch-in" | "punch-out" | "break-start" | "break-end" | null;
  liveWorkedMs: number;
  /** Elapsed time for the current open break. */
  liveBreakSessionMs?: number;
  /** Total break used today including the open break. Falls back to stored total. */
  liveBreakUsedMs?: number;
  onPunchIn: () => void;
  onPunchOut: () => void;
  onBreakStart: () => void;
  onBreakEnd: () => void;
  onRequestCorrection?: () => void;
}) {
  const hasPunchedIn = today?.hasPunchedIn ?? false;
  const hasPunchedOut = today?.hasPunchedOut ?? false;
  const onBreak = today?.onBreak ?? false;
  const isHalfDayLeave = isHalfDayWorkMode(today?.workMode);
  const workGoalHours = today?.idealHours ?? (isHalfDayLeave ? 4 : IDEAL_WORKING_HOURS);
  const leavePunchBlocked = Boolean(today?.leavePunchBlocked);
  const leavePunchBlockMessage = today?.leavePunchBlockMessage?.trim() ?? "";
  const leaveOpenSession = leavePunchBlocked && hasPunchedIn && !hasPunchedOut;
  const showLeaveUnavailable = leavePunchBlocked && !leaveOpenSession;
  const phase = getPhase(today, hasPunchedIn, hasPunchedOut, onBreak);
  const dayOutcome = getDayOutcome(today);
  const shortfallAmount = parseShortfallAmount(today?.overtime);
  const config =
    phase === "done" && dayOutcome ? doneOutcomeConfig[dayOutcome] : phaseConfig[phase];
  const PhaseIcon = config.icon;
  const firstName = userName?.split(" ")[0] ?? "there";

  const fourthStat = !hasPunchedOut
    ? { label: "Overtime", value: "—", tone: "default" as const }
    : dayOutcome === "short" && shortfallAmount
      ? {
          label: "Early Out",
          value: shortfallAmount,
          tone: "warning" as const,
        }
      : dayOutcome === "overtime" && today?.overtime && today.overtime !== "—"
        ? { label: "Overtime", value: today.overtime, tone: "success" as const }
        : { label: "Overtime", value: "—", tone: "default" as const };

  const breakUsedMs =
    liveBreakUsedMs ??
    parseDurationToMs(today?.totalBreakTime ?? "") + (onBreak ? liveBreakSessionMs : 0);

  const theme = heroThemes[config.theme];
  const goalMs = workGoalHours * 60 * 60 * 1000;
  const breakAllowanceHours = today?.idealBreakHours ?? IDEAL_BREAK_HOURS;
  const breakAllowanceMs = breakAllowanceHours * 60 * 60 * 1000;
  const workPct = goalMs > 0 ? Math.min(100, (liveWorkedMs / goalMs) * 100) : 0;
  const breakPct = breakAllowanceMs > 0 ? Math.min(100, (breakUsedMs / breakAllowanceMs) * 100) : 0;
  const remainingMs = Math.max(0, goalMs - liveWorkedMs);
  const barPct = phase === "break" ? breakPct : workPct;
  const showTimeline = phase === "working" || phase === "break" || phase === "done";
  const now = new Date();
  const estimatedOut =
    phase === "working" && remainingMs > 0
      ? formatClock(new Date(now.getTime() + remainingMs))
      : "";

  if (loading && !today) {
    return <PunchDeskSkeleton />;
  }

  return (
    <div className="border-ex-border bg-ex-elevated overflow-hidden rounded-2xl border shadow-sm dark:shadow-none">
      <div className="relative overflow-hidden bg-[#f5f8fe] px-6 pt-7 pb-6 sm:px-8 sm:pt-8 dark:bg-[#0a1020]">
        <div
          className={cn(
            "pointer-events-none absolute -top-10 -right-10 size-48 rounded-full blur-3xl",
            theme.blobB,
          )}
        />
        <div
          className={cn(
            "pointer-events-none absolute -bottom-16 -left-10 size-44 rounded-full blur-3xl",
            theme.blobA,
          )}
        />

        <div className="relative flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
          <div className="space-y-3">
            <p className="text-ex-muted text-sm font-medium">
              {getGreeting()}, <span className="text-ex-primary font-semibold">{firstName}</span>
            </p>
            <div className="flex items-start gap-3">
              <div
                className={cn(
                  "flex size-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br text-white shadow-lg",
                  theme.tile,
                  theme.tileShadow,
                  (phase === "working" || phase === "break") && "animate-pulse",
                )}
              >
                <PhaseIcon className="size-6" aria-hidden />
              </div>
              <div>
                <h2 className="text-ex-primary text-xl font-bold tracking-tight sm:text-2xl">
                  {config.title}
                </h2>
                <p className="text-ex-muted mt-1 max-w-md text-sm leading-relaxed">
                  {config.subtitle}
                </p>
              </div>
            </div>
            {showLeaveUnavailable ? (
              <Badge variant="info" className="w-fit gap-1.5">
                On Leave — Punch Blocked
              </Badge>
            ) : leaveOpenSession ? (
              <Badge variant="info" className="w-fit gap-1.5">
                On Leave After This Punch Out
              </Badge>
            ) : today?.status && hasPunchedIn ? (
              <Badge variant={statusBadgeVariant(today.status)} className="w-fit">
                {onBreak && today.breakStart
                  ? `On break · since ${today.breakStart}`
                  : today.status}
                {!onBreak && hasPunchedOut && today.punchOut ? ` · Out ${today.punchOut}` : ""}
                {!onBreak && !hasPunchedOut && today.punchIn ? ` · In ${today.punchIn}` : ""}
              </Badge>
            ) : !hasPunchedIn ? (
              <Badge variant="info" className="w-fit gap-1.5">
                <LogIn className="size-3.5" aria-hidden />
                Punch In Not Done
              </Badge>
            ) : null}
          </div>

          {loading ? (
            <div
              className="flex flex-col items-end gap-2 lg:w-64"
              aria-busy
              aria-label="Refreshing attendance"
            >
              <Skeleton className="h-10 w-56 rounded-md" />
              <Skeleton className="h-3 w-36 rounded-md" />
            </div>
          ) : phase === "break" ? (
            <div className="lg:text-right">
              <p className="text-ex-muted text-[11px] font-semibold tracking-wider uppercase">
                On Break
              </p>
              <p
                className={cn(
                  "mt-1 font-mono text-4xl font-semibold tabular-nums sm:text-5xl",
                  theme.timerText,
                )}
              >
                {formatDurationHms(liveBreakSessionMs)}
              </p>
              <p className="text-ex-muted mt-1 text-sm">
                {formatDuration(breakUsedMs)} of {breakAllowanceHours}h break used
              </p>
            </div>
          ) : phase === "working" ? (
            <div className="lg:text-right">
              <p className="text-ex-muted text-[11px] font-semibold tracking-wider uppercase">
                Worked Today
              </p>
              <p
                className={cn(
                  "mt-1 font-mono text-4xl font-semibold tabular-nums sm:text-5xl",
                  theme.timerText,
                )}
              >
                {formatDurationHms(liveWorkedMs)}
              </p>
              <p className="text-ex-muted mt-1 flex items-center gap-2 text-sm lg:justify-end">
                <span className="relative flex size-2">
                  <span className="absolute inline-flex size-full animate-ping rounded-full bg-[#0ea5e9] opacity-60" />
                  <span className="relative inline-flex size-2 rounded-full bg-[#0ea5e9]" />
                </span>
                {remainingMs > 0
                  ? `${formatDuration(remainingMs)} work left`
                  : `${workGoalHours}h work done`}
              </p>
            </div>
          ) : phase === "done" ? (
            <div className="lg:text-right">
              <p className="text-ex-muted text-[11px] font-semibold tracking-wider uppercase">
                Today&apos;s Total
              </p>
              <p
                className={cn(
                  "mt-1 font-mono text-4xl font-semibold tabular-nums sm:text-5xl",
                  theme.timerText,
                )}
              >
                {today?.workingHours ?? "—"}
              </p>
              {dayOutcome === "short" && shortfallAmount ? (
                <p className="mt-1 text-sm font-medium text-orange-700 dark:text-orange-300">
                  {shortfallAmount} Short of {workGoalHours}h
                </p>
              ) : null}
              {dayOutcome === "overtime" && today?.overtime && today.overtime !== "—" ? (
                <p className="mt-1 text-sm font-medium text-teal-700 dark:text-teal-300">
                  +{today.overtime} Overtime
                </p>
              ) : null}
            </div>
          ) : (
            <div className="hidden items-center justify-center lg:flex lg:w-40">
              <div className="relative">
                <div className="absolute inset-0 animate-ping rounded-full bg-[#2563eb]/15" />
                <div className="relative flex size-24 items-center justify-center rounded-full border-2 border-dashed border-[#2563eb]/40 bg-white/70 dark:bg-white/5">
                  <Timer className="size-10 text-[#2563eb] dark:text-sky-300" aria-hidden />
                </div>
              </div>
            </div>
          )}
        </div>

        {showTimeline && !loading ? (
          <div className="relative mt-8">
            <div className="relative">
              {phase === "working" ? (
                <div
                  className="absolute -top-7 -translate-x-1/2 whitespace-nowrap"
                  style={{ left: `clamp(8%, ${barPct}%, 92%)` }}
                >
                  <span className="rounded-full bg-[#2563eb] px-2 py-0.5 text-[11px] font-medium text-white shadow-sm">
                    Now {formatClock(now)}
                  </span>
                </div>
              ) : null}
              <div className="h-2.5 overflow-hidden rounded-full bg-[#dbe7fb] dark:bg-white/10">
                <div
                  className={cn(
                    "h-full rounded-full bg-gradient-to-r transition-[width] duration-1000 ease-out",
                    theme.bar,
                  )}
                  style={{ width: `${barPct}%` }}
                />
              </div>
              {phase !== "done" ? (
                <span
                  className={cn(
                    "absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow dark:border-[#0a1020]",
                    theme.dot,
                  )}
                  style={{ left: `${barPct}%` }}
                />
              ) : null}
            </div>

            <div className="text-ex-muted mt-2 flex items-center justify-between text-xs">
              <span>{today?.punchIn ? `In ${today.punchIn}` : "In —"}</span>
              <span className="font-medium">
                {phase === "break"
                  ? `${Math.round(breakPct)}% of ${breakAllowanceHours}h break`
                  : `${Math.round(workPct)}% of ${workGoalHours}h goal`}
              </span>
              <span>
                {phase === "done" && today?.punchOut
                  ? `Out ${today.punchOut}`
                  : estimatedOut
                    ? `Out ≈ ${estimatedOut}`
                    : "Out —"}
              </span>
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              <span className="rounded-full bg-[#bae6fd]/60 px-3 py-1 text-xs font-medium text-[#0369a1] dark:bg-sky-400/15 dark:text-sky-200">
                Punched in {today?.punchIn || "—"}
              </span>
              <span className="rounded-full bg-[#fed7aa]/70 px-3 py-1 text-xs font-medium text-[#9a3412] dark:bg-orange-400/15 dark:text-orange-200">
                Break {formatDuration(breakUsedMs)}
              </span>
              <span className="rounded-full bg-[#99f6e4]/50 px-3 py-1 text-xs font-medium text-[#115e59] dark:bg-teal-400/15 dark:text-teal-200">
                Goal {workGoalHours}h
              </span>
            </div>
          </div>
        ) : null}
      </div>

      <div className="border-ex-border bg-ex-elevated space-y-4 border-t p-4 sm:p-6">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <StatPill
            label="Punch In"
            value={
              hasPunchedIn ? (today?.punchIn ?? "") : leavePunchBlocked ? "On Leave" : "Not Done"
            }
            highlight={hasPunchedIn}
            tone={hasPunchedIn ? "default" : leavePunchBlocked ? "info" : "pending"}
          />
          <StatPill label="Punch Out" value={today?.punchOut ?? ""} />
          <StatPill
            label="Break"
            value={
              hasPunchedIn
                ? isHalfDayLeave
                  ? "Not Allowed"
                  : formatDuration(breakUsedMs)
                : "0h 0m"
            }
            highlight={onBreak}
            tone={onBreak ? "warning" : "default"}
          />
          <StatPill label={fourthStat.label} value={fourthStat.value} tone={fourthStat.tone} />
        </div>

        {showLeaveUnavailable && leavePunchBlockMessage ? (
          <div
            role="status"
            className="border-ex-chip-info-border bg-ex-chip-info-bg flex items-start gap-3 rounded-xl border px-4 py-3"
          >
            <div className="bg-ex-elevated/80 flex size-9 shrink-0 items-center justify-center rounded-full">
              <Sun className="text-ex-chip-info-fg size-4" aria-hidden />
            </div>
            <div className="min-w-0 space-y-0.5">
              <p className="text-ex-chip-info-fg text-sm font-semibold">Punch Unavailable</p>
              <p className="text-ex-chip-info-fg/90 text-sm leading-relaxed">
                {leavePunchBlockMessage}
              </p>
            </div>
          </div>
        ) : null}

        {dayOutcome === "short" && shortfallAmount ? (
          <div
            role="status"
            className="flex items-start gap-3 rounded-xl border border-amber-200/90 bg-amber-50 px-4 py-3 dark:border-amber-800/60 dark:bg-amber-950/40"
          >
            <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-amber-100 dark:bg-amber-900/50">
              <LogOut className="size-4 text-amber-700 dark:text-amber-300" aria-hidden />
            </div>
            <div className="min-w-0 space-y-0.5">
              <p className="text-sm font-semibold text-amber-950 dark:text-amber-50">
                Punched Out Early
              </p>
              <p className="text-sm leading-relaxed text-amber-900/85 dark:text-amber-100/85">
                You left <span className="font-semibold tabular-nums">{shortfallAmount}</span>{" "}
                before your {workGoalHours}h work goal
                {today?.punchOut ? (
                  <>
                    {" "}
                    (out at <span className="font-medium">{today.punchOut}</span>)
                  </>
                ) : null}
                .
              </p>
              {today?.earlyLeaveReason?.trim() ? (
                <p className="mt-2 rounded-lg bg-amber-100/60 px-3 py-2 text-sm text-amber-950 dark:bg-amber-900/40 dark:text-amber-50">
                  <span className="font-medium">Reason: </span>
                  {today.earlyLeaveReason}
                </p>
              ) : null}
            </div>
          </div>
        ) : null}

        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
          {phase === "idle" ? (
            <Button
              size="lg"
              className="shadow-ex-secondary/20 min-h-12 min-w-[200px] flex-1 gap-2 text-base font-semibold shadow-md sm:flex-none"
              disabled={acting || loading || leavePunchBlocked}
              onClick={onPunchIn}
            >
              {actingAction === "punch-in" ? (
                <Loader2 className="size-5 animate-spin" />
              ) : (
                <LogIn className="size-5" />
              )}
              {actingAction === "punch-in" ? "Starting Your Day…" : "Punch In — Start My Day"}
            </Button>
          ) : null}

          {phase === "working" ? (
            <>
              <Button
                size="lg"
                variant="outline"
                className="h-12 gap-2 border-amber-300/60 bg-amber-50/80 text-amber-900 hover:bg-amber-100 dark:border-amber-700/50 dark:bg-amber-950/40 dark:text-amber-100 dark:hover:bg-amber-950/60 dark:hover:text-amber-50"
                disabled={acting || loading || isHalfDayLeave || leavePunchBlocked}
                onClick={onBreakStart}
              >
                {actingAction === "break-start" ? (
                  <Loader2 className="size-5 animate-spin" />
                ) : (
                  <Coffee className="size-5" />
                )}
                Take A Break
              </Button>
              <Button
                size="lg"
                variant="secondary"
                className="h-12 min-w-[160px] gap-2 font-semibold"
                disabled={acting || loading || (leavePunchBlocked && !leaveOpenSession)}
                onClick={onPunchOut}
              >
                {actingAction === "punch-out" ? (
                  <Loader2 className="size-5 animate-spin" />
                ) : (
                  <LogOut className="size-5" />
                )}
                Punch Out
              </Button>
            </>
          ) : null}

          {phase === "break" ? (
            <Button
              size="lg"
              className="h-12 min-w-[200px] flex-1 gap-2 text-base font-semibold sm:flex-none"
              disabled={acting || loading || (leavePunchBlocked && !leaveOpenSession)}
              onClick={onBreakEnd}
            >
              {actingAction === "break-end" ? (
                <Loader2 className="size-5 animate-spin" />
              ) : (
                <Sparkles className="size-5" />
              )}
              {actingAction === "break-end" ? "Wrapping Up Break…" : "Back to Work"}
            </Button>
          ) : null}

          {phase === "done" ? (
            dayOutcome === "short" ? (
              <p className="text-ex-primary flex flex-1 items-center gap-2 text-sm">
                <LogOut className="text-ex-accent size-4 shrink-0" aria-hidden />
                If your punch times are wrong, request a correction below.
              </p>
            ) : (
              <p className="text-ex-muted flex flex-1 items-center gap-2 text-sm">
                <PartyPopper className="size-4 shrink-0 text-emerald-600" aria-hidden />
                You&apos;re all set for today. Rest well!
              </p>
            )
          ) : null}

          {hasPunchedIn && onRequestCorrection ? (
            <Button
              variant="ghost"
              size="sm"
              className="text-ex-muted sm:ml-auto"
              onClick={onRequestCorrection}
            >
              Request Correction
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
