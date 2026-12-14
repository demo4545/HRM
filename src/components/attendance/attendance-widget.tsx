"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useState } from "react";
import { Clock, Loader2, LogIn } from "lucide-react";

import { PunchInBanner } from "@/components/attendance/punch-in-status-flag";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { useAuth } from "@/contexts/auth-provider";
import { useNotifications } from "@/contexts/notifications-provider";
import { toUserFacingActionError } from "@/lib/api/user-facing-error";
import { roleCanPunchInOut } from "@/lib/auth/roles";
import {
  IDEAL_WORKING_HOURS,
  WORK_MODE,
  WORK_MODE_OPTIONS,
  workModeOptionLabel,
} from "@/lib/attendance/constants";
import { formatDuration } from "@/lib/attendance/time";
import { useTodayAttendance } from "@/hooks/use-today-attendance";
import { cn } from "@/lib/utils";

const DONUT_SIZE = 168;
const DONUT_STROKE = 16;

/** Circular progress of worked time against the daily goal; hours worked sit in the centre. */
function AttendanceDonut({ workedMs, goalMs }: { workedMs: number; goalMs: number }) {
  const gradientId = useId();
  const radius = (DONUT_SIZE - DONUT_STROKE) / 2;
  const circumference = 2 * Math.PI * radius;
  const ratio = goalMs > 0 ? Math.max(0, Math.min(1, workedMs / goalMs)) : 0;
  const goalHours = Math.round((goalMs / (60 * 60 * 1000)) * 10) / 10;

  return (
    <div
      className="relative mx-auto shrink-0"
      style={{ width: DONUT_SIZE, height: DONUT_SIZE }}
      role="img"
      aria-label={`${formatDuration(workedMs)} worked of ${goalHours} hour goal`}
    >
      <svg width={DONUT_SIZE} height={DONUT_SIZE} viewBox={`0 0 ${DONUT_SIZE} ${DONUT_SIZE}`}>
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#2563eb" />
            <stop offset="100%" stopColor="#0ea5e9" />
          </linearGradient>
        </defs>
        <circle
          cx={DONUT_SIZE / 2}
          cy={DONUT_SIZE / 2}
          r={radius}
          fill="none"
          stroke="var(--ex-border)"
          strokeWidth={DONUT_STROKE}
        />
        <circle
          cx={DONUT_SIZE / 2}
          cy={DONUT_SIZE / 2}
          r={radius}
          fill="none"
          stroke={`url(#${gradientId})`}
          strokeWidth={DONUT_STROKE}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - ratio)}
          transform={`rotate(-90 ${DONUT_SIZE / 2} ${DONUT_SIZE / 2})`}
          className="transition-[stroke-dashoffset] duration-700 ease-out"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <p className="text-ex-primary text-2xl leading-tight font-bold tabular-nums">
          {formatDuration(workedMs)}
        </p>
        <p className="text-ex-muted text-xs">of {goalHours}h goal</p>
      </div>
    </div>
  );
}

function statusBadge(
  today: { hasPunchedIn?: boolean; hasPunchedOut?: boolean; onBreak?: boolean } | null | undefined,
): { label: string; variant: "success" | "warning" | "info" | "default" } {
  if (!today?.hasPunchedIn) return { label: "Not started", variant: "default" };
  if (today.hasPunchedOut) return { label: "Completed", variant: "info" };
  if (today.onBreak) return { label: "On break", variant: "warning" };
  return { label: "In progress", variant: "success" };
}

function AttendanceStatTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="border-ex-border bg-ex-surface/35 rounded-xl border px-4 py-3">
      <p className="text-ex-muted text-xs">{label}</p>
      <p className="text-ex-primary mt-1 text-lg font-semibold tabular-nums">{value}</p>
    </div>
  );
}

export function AttendanceWidget({
  className,
  loading: externalLoading,
}: {
  className?: string;
  /** When true, keep the loader even if attendance already finished fetching. */
  loading?: boolean;
}) {
  const { user } = useAuth();
  const router = useRouter();
  const { pushToast } = useNotifications();
  const { today, loading, acting, actingAction, liveWorkedMs, liveBreakUsedMs, runAction } =
    useTodayAttendance();
  const [workMode, setWorkMode] = useState<string>(WORK_MODE.FULL_DAY_ONSITE);
  const [redirecting, setRedirecting] = useState(false);

  // Warm up the punch desk so the redirect after punching in feels instant.
  useEffect(() => {
    router.prefetch("/employee/punch");
  }, [router]);

  const handlePunchIn = async () => {
    try {
      // The shared attendance state is updated by runAction, so the punch desk
      // opens already populated instead of fetching everything again.
      await runAction("punch-in", { workMode });
      setRedirecting(true);
      router.push("/employee/punch");
    } catch (err) {
      pushToast({
        title: "Punch in failed",
        body: toUserFacingActionError(err),
        variant: "error",
      });
    }
  };
  const punchingIn = actingAction === "punch-in" || redirecting;

  if (!user || !roleCanPunchInOut(user.role)) {
    return null;
  }

  const remainingMs = Math.max(0, IDEAL_WORKING_HOURS * 60 * 60 * 1000 - liveWorkedMs);
  const goalMs = IDEAL_WORKING_HOURS * 60 * 60 * 1000;
  const showLoading = externalLoading || loading;
  const badge = statusBadge(today);

  return (
    <Card className={cn("flex flex-col overflow-hidden", className)}>
      <CardHeader className="bg-ex-surface/40 flex flex-row items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <div className="bg-ex-secondary/15 text-ex-secondary flex size-10 shrink-0 items-center justify-center rounded-xl">
            <Clock className="size-5" />
          </div>
          <div className="min-w-0">
            <CardTitle>Today&apos;s Attendance</CardTitle>
            <p className="text-ex-muted mt-0.5 text-sm">Punch status and worked hours</p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {!showLoading ? (
            <Badge variant={badge.variant} className="whitespace-nowrap">
              {badge.label}
            </Badge>
          ) : null}
          <Link href="/employee/punch" className="shrink-0">
            <Button variant="outline" size="sm" type="button">
              Punch
            </Button>
          </Link>
        </div>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col p-5">
        {showLoading ? (
          <div className="grid items-center gap-5 sm:grid-cols-[auto_1fr]" aria-busy>
            <div className="bg-ex-surface mx-auto size-[168px] animate-pulse rounded-full" />
            <div className="grid grid-cols-2 gap-3">
              {Array.from({ length: 4 }, (_, index) => (
                <div key={index} className="bg-ex-surface h-16 animate-pulse rounded-xl" />
              ))}
            </div>
          </div>
        ) : !today?.hasPunchedIn ? (
          <div className="grid items-center gap-5 sm:grid-cols-[auto_1fr]">
            <AttendanceDonut workedMs={0} goalMs={goalMs} />
            <div className="space-y-3">
              <PunchInBanner />
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <Select
                  value={workMode}
                  onChange={(e) => setWorkMode(e.target.value)}
                  disabled={acting || punchingIn}
                  aria-label="Work mode"
                  className="sm:max-w-56"
                >
                  {WORK_MODE_OPTIONS.map((option) => (
                    <option key={option} value={option}>
                      {workModeOptionLabel(option)}
                    </option>
                  ))}
                </Select>
                <Button
                  type="button"
                  className="sm:ml-auto"
                  disabled={acting || punchingIn}
                  onClick={() => void handlePunchIn()}
                >
                  {punchingIn ? (
                    <>
                      <Loader2 className="size-4 animate-spin" aria-hidden />
                      {redirecting ? "Opening Punch Desk…" : "Punching In…"}
                    </>
                  ) : (
                    <>
                      <LogIn className="size-4" aria-hidden />
                      Punch In
                    </>
                  )}
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <div className="grid items-center gap-5 sm:grid-cols-[auto_1fr]">
            <AttendanceDonut workedMs={liveWorkedMs} goalMs={goalMs} />
            <div className="grid grid-cols-2 gap-3">
              <AttendanceStatTile label="Punch in" value={today.punchIn || "—"} />
              <AttendanceStatTile
                label="Work left"
                value={today.hasPunchedOut ? "—" : formatDuration(remainingMs)}
              />
              <AttendanceStatTile label="Break" value={formatDuration(liveBreakUsedMs)} />
              <AttendanceStatTile label="Punch out" value={today.punchOut || "—"} />
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
