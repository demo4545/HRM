"use client";

import { readResponseJson } from "@/lib/api/read-response-json";
import Link from "next/link";
import { ArrowLeft, Ban, CalendarDays, Undo2, Wallet } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AccessDenied } from "@/components/ui/access-denied";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { ConfirmationDialog } from "@/components/ui/confirmation-dialog";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { summarizeLeaveRange } from "@/lib/attendance/leave-days";
import { formatIsoDate } from "@/lib/attendance/time";
import { parseLeaveDisplayDate } from "@/lib/attendance/leave-range-display";
import { formatLeaveDayCount } from "@/lib/attendance/leave-display";
import { Switch } from "@/components/ui/switch";
import { useAuth } from "@/contexts/auth-provider";
import { toUserFacingActionError, toUserFacingFetchError } from "@/lib/api/user-facing-error";
import { useNotifications } from "@/contexts/notifications-provider";
import { roleCanApplyLeave } from "@/lib/auth/roles";
import { cn } from "@/lib/utils";

type UnpaidLeaveEntry = {
  slot: string;
  date: string;
  duration: string;
  reason: string;
  status: string;
  rejectReason: string;
  cancelReason?: string;
  days: number;
  /** Present for entries that can be cancelled / withdrawn. */
  leaveType?: string;
  rowIndexes?: number[];
};

type LeaveApplication = {
  id: string;
  leaveType: string;
  slot: string;
  date: string;
  duration: string;
  reason: string;
  status: string;
  rejectReason: string;
  cancelReason?: string;
  days?: number;
  rowIndexes?: number[];
};

type CancelAction = "withdraw" | "cancel";

type CancelTarget = {
  action: CancelAction;
  leaveType: string;
  rowIndexes: number[];
  date: string;
  startsOnOrBeforeToday: boolean;
};

type LeavePolicyBalance = {
  allocated: number;
  accrued: number;
  used: number;
  expired: number;
  available: number;
  remaining: number;
};

type LeaveBalanceResponse = {
  success: boolean;
  birthdayDate?: string;
  birthdayDateIso?: string;
  paid: LeavePolicyBalance;
  casual: LeavePolicyBalance;
  sick: LeavePolicyBalance;
  unpaid: {
    used: number;
    leaves: UnpaidLeaveEntry[];
  };
  birthday: LeavePolicyBalance;
  applications?: LeaveApplication[];
};

function statusBadgeVariant(status: string): "default" | "success" | "warning" | "danger" {
  const normalized = status.trim().toLowerCase();
  if (normalized === "accepted") return "success";
  if (normalized === "applied") return "warning";
  if (normalized === "rejected") return "danger";
  if (normalized === "cancellation requested") return "warning";
  return "default";
}

function leaveDateToIso(value: string): string {
  const parsed = parseLeaveDisplayDate(value);
  if (!parsed) return "";
  return `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, "0")}-${String(
    parsed.getDate(),
  ).padStart(2, "0")}`;
}

/**
 * Pending requests can be withdrawn; approved leave that still has upcoming dates can be
 * cancelled (HR approval needed). Everything else has no action.
 */
function getCancelTarget(
  item: {
    status: string;
    date: string;
    leaveType?: string;
    rowIndexes?: number[];
  },
  todayIso: string,
): CancelTarget | null {
  if (!item.leaveType || !item.rowIndexes || item.rowIndexes.length === 0) return null;

  const status = item.status.trim().toLowerCase();
  const startIso = leaveDateToIso(item.date);
  const endIso = leaveDateToIso(item.date.split(" - ").at(-1) ?? "");

  let action: CancelAction | null = null;
  if (status === "applied") action = "withdraw";
  if (status === "accepted" && endIso && endIso > todayIso) action = "cancel";
  if (!action) return null;

  return {
    action,
    leaveType: item.leaveType,
    rowIndexes: item.rowIndexes,
    date: item.date,
    startsOnOrBeforeToday: Boolean(startIso) && startIso <= todayIso,
  };
}

function LeaveCancelNotes({ status, cancelReason }: { status: string; cancelReason?: string }) {
  const normalized = status.trim().toLowerCase();

  if (normalized !== "cancellation requested" && normalized !== "cancelled") {
    return null;
  }

  const isPending = normalized === "cancellation requested";

  return (
    <div className="space-y-2.5">
      {isPending && (
        <div className="rounded-lg border border-amber-500/20 bg-amber-500/5 p-3">
          <div className="flex items-center gap-2">
            <span className="size-2 rounded-full bg-amber-500" />
            <p className="text-sm font-medium text-amber-700 dark:text-amber-400">
              Awaiting HR Approval
            </p>
          </div>

          <p className="text-ex-muted mt-1.5 pl-4 text-xs leading-relaxed">
            Your cancellation request has been submitted. Your leave remains approved until HR
            processes your request.
          </p>
        </div>
      )}

      {cancelReason && (
        <div className="bg-ex-surface/70 rounded-lg px-0 py-2.5">
          <p className="text-ex-muted text-[10px] font-semibold tracking-wider uppercase">
            {isPending ? "Reason for cancellation" : "Cancellation reason"}
          </p>

          <p className="text-ex-primary mt-1 text-sm">{cancelReason}</p>
        </div>
      )}
    </div>
  );
}

function formatLeaveTypeLabel(leaveType: string): string {
  const labels: Record<string, string> = {
    paid: "Paid",
    casual: "Casual",
    sick: "Sick",
    birthday: "Birthday",
    unpaid: "Unpaid",
  };
  return labels[leaveType] ?? leaveType;
}

const LEAVE_TYPE_OPTIONS = [
  { value: "paid", label: "Paid" },
  { value: "casual", label: "Casual" },
  { value: "sick", label: "Sick" },
  { value: "birthday", label: "Birthday" },
  { value: "unpaid", label: "Unpaid" },
] as const;

type LeaveTypeValue = (typeof LEAVE_TYPE_OPTIONS)[number]["value"];

function getLeaveTypeAvailable(
  balances: LeaveBalanceResponse,
  leaveType: LeaveTypeValue,
): number | null {
  if (leaveType === "unpaid") return null;

  return balances[leaveType].available;
}

function getAvailableLeaveTypes(
  balances: LeaveBalanceResponse | null,
  loading: boolean,
): Array<(typeof LEAVE_TYPE_OPTIONS)[number]> {
  if (loading || !balances) {
    return [...LEAVE_TYPE_OPTIONS];
  }

  return LEAVE_TYPE_OPTIONS.filter((option) => {
    if (option.value === "unpaid") return true;
    return (getLeaveTypeAvailable(balances, option.value) ?? 0) > 0;
  });
}

function BalanceRow({
  title,
  detail,
  badge,
  badgeVariant = "default",
}: {
  title: string;
  detail: string;
  badge: string;
  badgeVariant?: "default" | "accent" | "success" | "warning" | "danger";
}) {
  return (
    <div className="bg-ex-surface/60 border-ex-border flex items-start justify-between gap-3 rounded-lg border px-3 py-2.5">
      <div className="min-w-0 space-y-0.5">
        <p className="text-ex-primary text-sm font-medium">{title}</p>
        <p className="text-ex-muted text-xs leading-snug">{detail}</p>
      </div>
      <Badge variant={badgeVariant} className="shrink-0">
        {badge}
      </Badge>
    </div>
  );
}

function LeaveCancelButton({
  target,
  disabled,
  onSelect,
}: {
  target: CancelTarget | null;
  disabled?: boolean;
  onSelect: (target: CancelTarget) => void;
}) {
  if (!target) return null;

  const isWithdraw = target.action === "withdraw";

  return (
    <div className="mt-6 flex justify-end">
      <Button
        type="button"
        size="sm"
        className="ml-auto h-7 w-fit px-2 text-xs"
        variant="outline"
        disabled={disabled}
        onClick={() => onSelect(target)}
        aria-label={`${isWithdraw ? "Withdraw" : "Request cancellation of"} leave on ${target.date}`}
      >
        {isWithdraw ? (
          <Undo2 className="size-3.5" aria-hidden />
        ) : (
          <Ban className="size-3.5" aria-hidden />
        )}
        {isWithdraw ? "Withdraw" : "Cancel Leave"}
      </Button>
    </div>
  );
}

export default function LeaveDeskPage() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const canApplyLeave = user ? roleCanApplyLeave(user.role) : false;
  const { refresh: refreshNotifications, pushToast } = useNotifications();
  const [isSingleDay, setIsSingleDay] = useState(false);

  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");

  const [leaveType, setLeaveType] = useState("paid");
  const [duration, setDuration] = useState("full");
  const [reason, setReason] = useState("");

  const [submitting, setSubmitting] = useState(false);

  const [balancesLoading, setBalancesLoading] = useState(true);
  const [balances, setBalances] = useState<LeaveBalanceResponse | null>(null);

  const [cancelTarget, setCancelTarget] = useState<CancelTarget | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelling, setCancelling] = useState(false);

  const formDisabled = balancesLoading || submitting;

  const availableLeaveTypes = getAvailableLeaveTypes(balances, balancesLoading);
  const resolvedLeaveType = availableLeaveTypes.some((option) => option.value === leaveType)
    ? leaveType
    : (availableLeaveTypes[0]?.value ?? "unpaid");

  const isBirthdayLeave = resolvedLeaveType === "birthday";
  // Birthday leave is fixed to the employee's actual birthday (from their profile).
  const birthdayLeaveDateValue = isBirthdayLeave ? (balances?.birthdayDateIso ?? "") : "";

  const loadBalances = useCallback(async () => {
    if (!canApplyLeave) return;
    setBalancesLoading(true);
    try {
      const res = await fetch("/api/employee/leaves");
      const data = await readResponseJson<LeaveBalanceResponse & { message?: string }>(
        res,
        "fetch",
      );

      if (data.success) {
        setBalances(data);
      } else {
        pushToast({
          title: "Could not load leave balances",
          body: toUserFacingFetchError(),
          variant: "error",
        });
      }
    } catch (error) {
      pushToast({
        title: "Could not load leave balances",
        body: toUserFacingFetchError(error),
        variant: "error",
      });
    } finally {
      setBalancesLoading(false);
    }
  }, [canApplyLeave, pushToast]);

  useEffect(() => {
    if (!authLoading && user && !canApplyLeave) {
      router.replace("/dashboard");
    }
  }, [authLoading, user, canApplyLeave, router]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadBalances();
  }, [loadBalances]);

  if (!canApplyLeave) {
    return (
      <div className="mx-auto max-w-4xl space-y-6">
        <AccessDenied
          title="Leave Desk Unavailable"
          description="Leave applications are only available for Employee and HR Manager roles."
          action={
            <Link href="/dashboard">
              <Button variant="outline" size="sm">
                <ArrowLeft className="size-4" />
                Back to dashboard
              </Button>
            </Link>
          }
        />
      </div>
    );
  }

  const minLeaveDate = formatIsoDate();
  const birthdayPassed = Boolean(birthdayLeaveDateValue) && birthdayLeaveDateValue < minLeaveDate;
  const isHalfDay = duration === "half_am" || duration === "half_pm";

  const handleSingleDayChange = (checked: boolean) => {
    setIsSingleDay(checked);

    if (checked) {
      setToDate(fromDate);
      return;
    }

    // Multi-day leave is always full day.
    setDuration("full");
  };

  const handleFromDateChange = (value: string) => {
    setFromDate(value);

    if (isSingleDay || isHalfDay) {
      setToDate(value);
    }
  };

  const handleDurationChange = (value: string) => {
    setDuration(value);

    if (value === "half_am" || value === "half_pm") {
      setIsSingleDay(true);
      setToDate(fromDate);
    }
  };

  // Saturdays and Sundays do not use leave, so only working days are counted.
  const leaveDaySummary = (() => {
    if (isBirthdayLeave || !fromDate) return null;
    const endDate = isSingleDay || isHalfDay ? fromDate : toDate;
    if (!endDate) return null;
    return summarizeLeaveRange(fromDate, endDate);
  })();
  const weekendDays = leaveDaySummary?.weekendDays ?? 0;
  const onlyWeekend = leaveDaySummary != null && leaveDaySummary.workingDays === 0;

  const totalDays = (() => {
    if (isBirthdayLeave) return 1;
    if (!leaveDaySummary || leaveDaySummary.workingDays === 0) return 0;
    return duration === "full" ? leaveDaySummary.workingDays : 0.5;
  })();

  const submitLeaveRequest = async () => {
    if (isBirthdayLeave) {
      if (!birthdayLeaveDateValue) {
        pushToast({
          title: "Birthday Not Set",
          body: "Your date of birth is not set on your profile. Please ask HR to add it.",
          variant: "error",
        });
        return;
      }
      if (birthdayPassed) {
        pushToast({
          title: "Birthday Has Passed",
          body: "Your birthday this year has already passed, so birthday leave can no longer be applied.",
          variant: "error",
        });
        return;
      }
    } else {
      if (!fromDate) {
        pushToast({
          title: "Date Required",
          body: "Please select a date.",
          variant: "error",
        });
        return;
      }

      if (!isSingleDay && !isHalfDay && !toDate) {
        pushToast({
          title: "End Date Required",
          body: "Please select an end date.",
          variant: "error",
        });
        return;
      }

      if (onlyWeekend) {
        pushToast({
          title: "Weekend Selected",
          body: "The selected dates are on a weekend, so no leave is needed. Please choose working days.",
          variant: "error",
        });
        return;
      }

      if (!reason.trim()) {
        pushToast({
          title: "Reason Required",
          body: "Please provide a reason for leave.",
          variant: "error",
        });
        return;
      }
    }

    setSubmitting(true);
    setBalancesLoading(true);

    try {
      const body = isBirthdayLeave
        ? { leaveType: "birthday", fromDate: birthdayLeaveDateValue }
        : {
            leaveType: resolvedLeaveType,
            duration,
            fromDate,
            toDate: isSingleDay || isHalfDay ? fromDate : toDate,
            totalDays,
            reason,
          };

      const res = await fetch("/api/employee/leaves", {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      });

      const data = await readResponseJson<{
        success?: boolean;
        message?: string;
        [key: string]: unknown;
      }>(res, "action");

      if (!data.success) {
        throw new Error(data.message);
      }

      setFromDate("");
      setToDate("");
      setReason("");
      setLeaveType("paid");
      setDuration("full");
      setIsSingleDay(false);
      const skippedWeekendDays = Number(data.skippedWeekendDays ?? 0);
      pushToast({
        title: "Leave Submitted",
        body:
          skippedWeekendDays > 0
            ? `Your leave request was submitted for approval. ${skippedWeekendDays} weekend day${skippedWeekendDays === 1 ? "" : "s"} not counted.`
            : "Your leave request was submitted for approval.",
        variant: "success",
      });
      await loadBalances();
      await refreshNotifications();
    } catch (error) {
      pushToast({
        title: "Submit Failed",
        body: toUserFacingActionError(error),
        variant: "error",
      });
    } finally {
      setSubmitting(false);
      setBalancesLoading(false);
    }
  };

  const closeCancelDialog = () => {
    if (cancelling) return;
    setCancelTarget(null);
    setCancelReason("");
  };

  const confirmCancel = async () => {
    if (!cancelTarget) return;

    if (cancelTarget.action === "cancel" && !cancelReason.trim()) {
      pushToast({
        title: "Reason Required",
        body: "Please tell HR why you want to cancel this approved leave.",
        variant: "error",
      });
      return;
    }

    setCancelling(true);
    try {
      const res = await fetch("/api/employee/leaves/cancel", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: cancelTarget.rowIndexes.map((rowIndex) => ({
            rowIndex,
            leaveType: cancelTarget.leaveType,
          })),
          reason: cancelReason.trim(),
        }),
      });

      const data = await readResponseJson<{
        success?: boolean;
        message?: string;
        withdrawn?: number;
        cancellationRequested?: number;
      }>(res, "action");

      if (!data.success) {
        throw new Error(data.message);
      }

      const wasWithdrawn = (data.withdrawn ?? 0) > 0;
      pushToast({
        title: wasWithdrawn ? "Leave Withdrawn" : "Cancellation Requested",
        body: wasWithdrawn
          ? "Your leave request was withdrawn and your balance has been restored."
          : "Your cancellation request was sent to HR. The leave stays approved until HR confirms.",
        variant: "success",
      });

      setCancelTarget(null);
      setCancelReason("");
      await loadBalances();
      await refreshNotifications();
    } catch (error) {
      pushToast({
        title: "Cancel Failed",
        body: toUserFacingActionError(error),
        variant: "error",
      });
    } finally {
      setCancelling(false);
    }
  };

  const todayIso = formatIsoDate();
  const applications = balances?.applications ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Leave Desk"
        description="Apply for leave and track balances. Requests stay Applied until HR accepts or rejects them. You can withdraw a pending request or ask HR to cancel upcoming approved leave."
      />
      <div className="grid items-start gap-5 lg:grid-cols-3">
        <Card className="overflow-hidden lg:col-span-2">
          <CardHeader className="bg-ex-surface/30">
            <div className="flex items-start gap-3">
              <div className="bg-ex-secondary/10 text-ex-secondary flex size-9 shrink-0 items-center justify-center rounded-lg">
                <CalendarDays className="size-4" aria-hidden />
              </div>
              <div className="min-w-0 space-y-0.5">
                <CardTitle>Apply For Leave</CardTitle>
                <CardDescription>Choose a type, dates, and submit for approval.</CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-5 pt-5">
            <div className={cn("grid gap-4", isSingleDay || isHalfDay ? "sm:grid-cols-2" : "")}>
              <div className="space-y-2">
                <Label>Leave Type</Label>
                <Select
                  value={resolvedLeaveType}
                  onChange={(e) => setLeaveType(e.target.value)}
                  disabled={formDisabled}
                >
                  {availableLeaveTypes.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </Select>
                {!balancesLoading &&
                balances &&
                availableLeaveTypes.length < LEAVE_TYPE_OPTIONS.length ? (
                  <p className="text-ex-muted text-xs">
                    Leave types with no remaining balance are hidden from this list.
                  </p>
                ) : null}
              </div>

              {!isBirthdayLeave && (isSingleDay || isHalfDay) ? (
                <div className="space-y-2">
                  <Label>Duration</Label>
                  <Select
                    value={duration}
                    onChange={(e) => handleDurationChange(e.target.value)}
                    disabled={formDisabled}
                  >
                    <option value="full">Full Day</option>
                    <option value="half_am">Half Day · Morning</option>
                    <option value="half_pm">Half Day · Afternoon</option>
                  </Select>
                </div>
              ) : null}
            </div>

            {isBirthdayLeave ? (
              <div className="border-ex-border bg-ex-surface/40 space-y-3 rounded-xl border p-4">
                <div className="space-y-2">
                  <Label>Birthday Date</Label>
                  <Input
                    type="date"
                    min={birthdayLeaveDateValue || undefined}
                    max={birthdayLeaveDateValue || undefined}
                    value={birthdayLeaveDateValue}
                    readOnly
                    disabled
                  />
                  <p className="text-ex-muted text-xs">
                    {!birthdayLeaveDateValue
                      ? "Your date of birth is not set on your profile. Please ask HR to add it."
                      : birthdayPassed
                        ? "Your birthday this year has already passed, so birthday leave can no longer be applied."
                        : "Birthday leave is available only on your birthday, taken from your profile. It counts as 1 day."}
                  </p>
                </div>
              </div>
            ) : (
              <>
                <div className="border-ex-border bg-ex-surface/40 space-y-4 rounded-xl border p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-ex-primary text-sm font-medium">Leave Dates</p>
                      <p className="text-ex-muted text-xs">
                        {isSingleDay || isHalfDay
                          ? "One calendar day"
                          : "Select a from and to date range"}
                      </p>
                    </div>
                    <label className="border-ex-border bg-ex-elevated flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1.5">
                      <Switch
                        checked={isSingleDay}
                        onCheckedChange={handleSingleDayChange}
                        disabled={formDisabled}
                      />
                      <span className="text-ex-primary text-xs font-medium">Single Day</span>
                    </label>
                  </div>

                  <div
                    className={
                      isSingleDay || isHalfDay ? "grid gap-4" : "grid gap-4 sm:grid-cols-2"
                    }
                  >
                    <div className="space-y-2">
                      <Label>{isSingleDay || isHalfDay ? "Date" : "From Date"}</Label>
                      <Input
                        type="date"
                        min={minLeaveDate}
                        value={fromDate}
                        onChange={(e) => handleFromDateChange(e.target.value)}
                        disabled={formDisabled}
                      />
                    </div>

                    {!isSingleDay && !isHalfDay ? (
                      <div className="space-y-2">
                        <Label>To Date</Label>
                        <Input
                          type="date"
                          min={fromDate || minLeaveDate}
                          value={toDate}
                          onChange={(e) => setToDate(e.target.value)}
                          disabled={formDisabled}
                        />
                      </div>
                    ) : null}
                  </div>
                </div>

                <div className="space-y-2">
                  <Label>Reason</Label>
                  <Textarea
                    rows={3}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Reason For leave"
                    disabled={formDisabled}
                  />
                </div>
              </>
            )}

            <div className="border-ex-border flex flex-wrap items-center justify-between gap-3 border-t pt-4">
              {!isBirthdayLeave ? (
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="accent">
                    Total Leave: {totalDays} Day
                    {totalDays > 0 ? "s" : ""}
                  </Badge>
                  {weekendDays > 0 ? (
                    <span className="text-ex-muted text-xs">
                      {onlyWeekend
                        ? "These dates are on a weekend, so no leave is needed."
                        : `${weekendDays} weekend day${weekendDays === 1 ? "" : "s"} not counted`}
                    </span>
                  ) : null}
                </div>
              ) : (
                <span className="text-ex-muted text-xs">Birthday leave counts as 1 day.</span>
              )}
              <Button
                className="ml-auto w-fit"
                onClick={submitLeaveRequest}
                disabled={
                  formDisabled ||
                  onlyWeekend ||
                  (isBirthdayLeave && (!birthdayLeaveDateValue || birthdayPassed))
                }
              >
                {formDisabled ? (submitting ? "Submitting…" : "Loading…") : "Submit For Approval"}
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card className="overflow-hidden">
          <CardHeader className="bg-ex-surface/30">
            <div className="flex items-start gap-3">
              <div className="bg-ex-secondary/10 text-ex-secondary flex size-9 shrink-0 items-center justify-center rounded-lg">
                <Wallet className="size-4" aria-hidden />
              </div>
              <div className="min-w-0 space-y-0.5">
                <CardTitle>Balances</CardTitle>
                <CardDescription>Your current leave entitlements.</CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-2.5 pt-5">
            <BalanceRow
              title="Paid Leave"
              detail={
                balancesLoading
                  ? "Loading monthly accrual…"
                  : `${balances?.paid?.used ?? 0} used · ${balances?.paid?.accrued ?? 0}/${balances?.paid?.allocated ?? 12} accrued`
              }
              badge={`${balancesLoading ? "…" : (balances?.paid?.available ?? 0)} Available`}
            />
            <BalanceRow
              title="Sick Leave"
              detail={
                balancesLoading
                  ? "Loading quarterly entitlement…"
                  : `${balances?.sick?.remaining ?? 0}/${balances?.sick?.allocated ?? 4} yearly remaining · ${balances?.sick?.expired ?? 0} expired`
              }
              badge={`${balancesLoading ? "…" : (balances?.sick?.available ?? 0)} This Quarter`}
            />
            <BalanceRow
              title="Casual Leave"
              detail={
                balancesLoading
                  ? "Loading quarterly entitlement…"
                  : `${balances?.casual?.remaining ?? 0}/${balances?.casual?.allocated ?? 4} yearly remaining · ${balances?.casual?.expired ?? 0} expired`
              }
              badge={`${balancesLoading ? "…" : (balances?.casual?.available ?? 0)} This Quarter`}
            />
            <BalanceRow
              title="Birthday Leave"
              detail="One day per calendar year"
              badge={`${balancesLoading ? "…" : (balances?.birthday?.available ?? 0)} Available`}
              badgeVariant="accent"
            />
            <BalanceRow
              title="Unpaid Leave"
              detail="Tracked separately from paid entitlements"
              badge={`${balancesLoading ? "…" : (balances?.unpaid?.used ?? 0)} Used`}
              badgeVariant="accent"
            />

            {(balances?.unpaid?.leaves?.length ?? 0) > 0 && (
              <div className="space-y-2 border-t pt-3">
                <p className="text-ex-muted text-xs font-medium tracking-wide uppercase">
                  Unpaid Leave History
                </p>
                <ul className="max-h-48 space-y-2 overflow-y-auto">
                  {balances?.unpaid?.leaves.map((leave, index) => (
                    <li
                      key={`${leave.date}-${leave.slot}-${index}`}
                      className="bg-ex-surface border-ex-border rounded-lg border p-2.5 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium">
                          {leave.date} {leave.duration ? ` · ${leave.duration}` : ""}
                        </span>
                        <div className="flex shrink-0 items-center gap-2">
                          {leave.status ? (
                            <Badge variant={statusBadgeVariant(leave.status)}>{leave.status}</Badge>
                          ) : null}
                          <span className="text-ex-muted">{formatLeaveDayCount(leave.days)}</span>
                        </div>
                      </div>
                      {leave.reason ? <p className="text-ex-muted mt-1">{leave.reason}</p> : null}
                      {leave.rejectReason ? (
                        <p className="mt-1 text-rose-600 dark:text-rose-400">
                          Rejected: {leave.rejectReason}
                        </p>
                      ) : null}
                      <LeaveCancelNotes status={leave.status} cancelReason={leave.cancelReason} />
                      <LeaveCancelButton
                        target={getCancelTarget(
                          { ...leave, leaveType: leave.leaveType ?? "unpaid" },
                          todayIso,
                        )}
                        disabled={cancelling}
                        onSelect={(target) => {
                          setCancelReason("");
                          setCancelTarget(target);
                        }}
                      />
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {applications.length > 0 && (
              <div className="space-y-2 border-t pt-3">
                <p className="text-ex-muted text-xs font-medium tracking-wide uppercase">
                  Your Leave Applications
                </p>
                <ul className="max-h-56 space-y-2 overflow-y-auto">
                  {applications.map((application) => (
                    <li
                      key={`${application.id}:${application.date}:${application.status}`}
                      className="bg-ex-surface border-ex-border space-y-3 rounded-xl border p-3.5"
                    >
                      {/* Header */}
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-ex-primary text-sm font-semibold">
                            {formatLeaveTypeLabel(application.leaveType)} Leave
                          </p>

                          <p className="text-ex-muted mt-0.5 text-xs">
                            {application.date}
                            {application.duration ? ` · ${application.duration}` : ""}
                          </p>
                        </div>

                        <div className="flex shrink-0 items-center gap-2">
                          {application.status && (
                            <Badge variant={statusBadgeVariant(application.status)}>
                              {application.status}
                            </Badge>
                          )}

                          {(application.days ?? 0) > 0 && (
                            <span className="text-ex-muted text-xs">
                              {formatLeaveDayCount(application.days ?? 0)}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Rejection information */}
                      {application.rejectReason && (
                        <div className="rounded-lg bg-rose-500/5 p-3">
                          <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
                            Rejection reason
                          </p>
                          <p className="text-ex-primary mt-1 text-sm">{application.rejectReason}</p>
                        </div>
                      )}

                      {/* Cancellation information */}
                      <LeaveCancelNotes
                        status={application.status}
                        cancelReason={application.cancelReason}
                      />

                      {/* Actions */}
                      <LeaveCancelButton
                        target={getCancelTarget(application, todayIso)}
                        disabled={cancelling}
                        onSelect={(target) => {
                          setCancelReason("");
                          setCancelTarget(target);
                        }}
                      />
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <p className="text-ex-muted border-ex-border border-t pt-3 text-xs leading-relaxed">
              Paid leave accrues monthly and carries forward within the calendar year. Sick and
              casual leave provide one day per quarter and expire when the quarter ends. Applied
              leaves count toward availability until rejected, withdrawn or cancelled. Cancelled
              leave no longer uses your balance.
            </p>
          </CardContent>
        </Card>
      </div>

      <ConfirmationDialog
        open={cancelTarget != null}
        title={
          cancelTarget?.action === "withdraw"
            ? "Withdraw Leave Request?"
            : "Request Leave Cancellation?"
        }
        description={
          cancelTarget ? (
            cancelTarget.action === "withdraw" ? (
              <>
                Withdraw your{" "}
                <span className="text-ex-primary font-medium">
                  {formatLeaveTypeLabel(cancelTarget.leaveType)} leave
                </span>{" "}
                request for <span className="text-ex-primary font-medium">{cancelTarget.date}</span>
                ? It will be marked Cancelled and your leave balance will be restored.
              </>
            ) : (
              <>
                Your{" "}
                <span className="text-ex-primary font-medium">
                  {formatLeaveTypeLabel(cancelTarget.leaveType)} leave
                </span>{" "}
                for <span className="text-ex-primary font-medium">{cancelTarget.date}</span> is
                already approved. HR will be notified, and the leave stays approved until HR
                confirms the cancellation.
                {cancelTarget.startsOnOrBeforeToday
                  ? " Dates that have already started or passed cannot be cancelled and stay as they are."
                  : ""}
              </>
            )
          ) : null
        }
        icon={
          cancelTarget?.action === "withdraw" ? (
            <Undo2 className="size-5 text-white" aria-hidden />
          ) : (
            <Ban className="size-5 text-white" aria-hidden />
          )
        }
        confirmText={
          cancelTarget?.action === "withdraw" ? "Withdraw Request" : "Send Cancellation Request"
        }
        cancelText={cancelTarget?.action === "withdraw" ? "Keep Request" : "Keep Leave"}
        busy={cancelling}
        busyText={cancelTarget?.action === "withdraw" ? "Withdrawing…" : "Sending…"}
        inputLabel={
          cancelTarget?.action === "cancel"
            ? "Reason For Cancellation (required)"
            : "Reason (optional)"
        }
        inputValue={cancelReason}
        onInputChange={setCancelReason}
        inputPlaceholder={
          cancelTarget?.action === "cancel"
            ? "Why do you need to cancel this approved leave?"
            : "Why are you withdrawing this request?"
        }
        inputRequired={cancelTarget?.action === "cancel"}
        onCancel={closeCancelDialog}
        onConfirm={() => void confirmCancel()}
      />
    </div>
  );
}
