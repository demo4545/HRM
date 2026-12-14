"use client";

import { readResponseJson } from "@/lib/api/read-response-json";
import Link from "next/link";
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  HelpCircle,
  Megaphone,
  Plus,
  Users,
  Wallet,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
// import {
//   Area,
//   AreaChart,
//   CartesianGrid,
//   ResponsiveContainer,
//   Tooltip,
//   XAxis,
//   YAxis,
// } from "recharts";
import { AttendanceWidget } from "@/components/attendance/attendance-widget";
import { AttendanceWeekCard } from "@/components/dashboard/attendance-week-card";
import { DashboardAnnouncements } from "@/components/dashboard/dashboard-announcements";
import {
  DashboardHeader,
  formatLongDate,
  HeaderActionLink,
} from "@/components/dashboard/dashboard-header";
import { DASHBOARD_PANEL_BODY, DashboardPanel } from "@/components/dashboard/dashboard-panel";
import { SummaryTile } from "@/components/dashboard/summary-tile";
import { LeaveBalanceCard } from "@/components/dashboard/leave-balance-card";
import { MyRequestsCard } from "@/components/dashboard/my-requests-card";
import { UpcomingEventsCard } from "@/components/dashboard/upcoming-events-card";
import { WeeklyHoursCard } from "@/components/dashboard/weekly-hours-card";
// import { DataTable } from "@/components/ui/data-table";
import { Badge } from "@/components/ui/badge";
// import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ROLES } from "@/app/consts/common";
import { useAuth } from "@/contexts/auth-provider";
import { canManageEmployees, roleCanPunchInOut } from "@/lib/auth/roles";
import { parseLeaveDisplayDate } from "@/lib/attendance/leave-range-display";
import { formatIsoDate } from "@/lib/attendance/time";
import { COMPANY_HOLIDAYS_2026, type CompanyHoliday } from "@/lib/company-holidays";
import { toUserFacingFetchError } from "@/lib/api/user-facing-error";
import { getDayStatus } from "@/lib/dashboard/day-status";
import { useHrSummary } from "@/hooks/use-hr-summary";
import { useMyLeaveSummary } from "@/hooks/use-my-leave-summary";
import { useWeekAttendance } from "@/hooks/use-week-attendance";
import { useTodayAttendance } from "@/hooks/use-today-attendance";
import { cn } from "@/lib/utils";

// const headcountTrend = [
//   { month: "Jan", onboarded: 4, attrition: 1 },
//   { month: "Feb", onboarded: 2, attrition: 0 },
//   { month: "Mar", onboarded: 5, attrition: 2 },
//   { month: "Apr", onboarded: 3, attrition: 1 },
//   { month: "May", onboarded: 6, attrition: 1 },
//   { month: "Jun", onboarded: 4, attrition: 0 },
// ];

// const leaveMix = [
//   { type: "Paid", value: 42 },
//   { type: "Sick", value: 18 },
//   { type: "Casual", value: 28 },
//   { type: "Unpaid", value: 6 },
// ];
// const leaveMax = Math.max(...leaveMix.map((r) => r.value), 1);

// const approvals = [
//   { id: "1", item: "Overtime — Neha Kapoor", owner: "HR queue", status: "Pending" },
//   { id: "2", item: "Leave — Rahul Mehta", owner: "Manager", status: "Pending" },
//   { id: "3", item: "Complaint — Floor 3 AC", owner: "Facilities", status: "In review" },
// ];

function formatCompactRupees(amount: number): string {
  if (amount >= 100000) return `₹${(amount / 100000).toFixed(1).replace(/\.0$/, "")}L`;
  if (amount >= 1000) return `₹${(amount / 1000).toFixed(1).replace(/\.0$/, "")}k`;
  return `₹${Math.round(amount)}`;
}

type OnLeaveEmployee = {
  id: string;
  employeeSheetRow: number;
  employeeId: string;
  employeeName: string;
  leaveType: string;
  duration: string;
  reason: string;
  date: string;
};

type UnapprovedAbsenceEmployee = {
  id: string;
  employeeSheetRow: number;
  employeeId: string;
  employeeName: string;
  profileImage?: string;
  reason: "no_punch";
  reasonLabel: string;
  leaveType: string;
  duration: string;
  date: string;
};

function displayDate(value: string): string {
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(date);
}

function employeeInitials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

function leaveDateLabel(value: string): string {
  const parts = value
    .split(" - ")
    .map((part) => parseLeaveDisplayDate(part))
    .filter((date): date is Date => Boolean(date));
  if (parts.length === 0) return value;

  const formatter = new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  if (parts.length === 1) return formatter.format(parts[0]);
  return `${formatter.format(parts[0])} – ${formatter.format(parts.at(-1)!)}`;
}

/** Compact full / half-day label for the Employees On Leave list. */
function leaveDurationMeta(duration: string): {
  label: string;
  kind: "full" | "am" | "pm" | "half";
} {
  const normalized = duration.trim().toLowerCase();
  if (!normalized) return { label: "Full day", kind: "full" };
  if (
    normalized === "half_am" ||
    (normalized.includes("half") && normalized.includes("am")) ||
    normalized.includes("first half")
  ) {
    return { label: "First half", kind: "am" };
  }
  if (
    normalized === "half_pm" ||
    (normalized.includes("half") && normalized.includes("pm")) ||
    normalized.includes("second half")
  ) {
    return { label: "Second half", kind: "pm" };
  }
  if (normalized.includes("half")) return { label: "Half day", kind: "half" };
  return { label: "Full day", kind: "full" };
}

function leaveTypeLabel(leaveType: string): string {
  const normalized = leaveType.trim().toLowerCase();
  if (!normalized || normalized === "leave") return "Leave";
  return `${normalized.charAt(0).toUpperCase()}${normalized.slice(1)} leave`;
}

function LeaveEmployeeCard({
  employee,
  birthday = false,
  showDetails = true,
}: {
  employee: OnLeaveEmployee;
  birthday?: boolean;
  showDetails?: boolean;
}) {
  const duration = leaveDurationMeta(employee.duration);
  const className = cn(
    "group flex items-center gap-3 px-4 py-3.5 transition",
    showDetails && "hover:bg-ex-surface",
  );
  const content = (
    <>
      <div
        className={
          birthday
            ? "flex size-10 shrink-0 items-center justify-center rounded-full bg-pink-500/15 text-xs font-bold text-pink-700 dark:text-pink-300"
            : "bg-ex-secondary/15 text-ex-secondary flex size-10 shrink-0 items-center justify-center rounded-full text-xs font-bold"
        }
      >
        {employeeInitials(employee.employeeName)}
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-ex-primary group-hover:text-ex-secondary truncate text-sm font-semibold transition">
          {employee.employeeName}
        </p>
        <p className="text-ex-muted mt-0.5 truncate text-xs">
          {showDetails ? `${leaveTypeLabel(employee.leaveType)} · ` : ""}
          {leaveDateLabel(employee.date)}
        </p>
      </div>
      <span
        className={cn(
          "inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-[11px] font-semibold tracking-wide",
          duration.kind === "full" &&
            "bg-ex-chip-warning-bg text-ex-chip-warning-fg ring-ex-chip-warning-border/60 ring-1",
          (duration.kind === "am" || duration.kind === "half") &&
            "bg-ex-chip-info-bg text-ex-chip-info-fg ring-ex-chip-info-border/60 ring-1",
          duration.kind === "pm" &&
            "bg-ex-secondary/12 text-ex-secondary ring-ex-secondary/25 ring-1",
        )}
      >
        {duration.label}
      </span>
      {showDetails ? (
        <span className="text-ex-muted group-hover:text-ex-secondary text-base transition">→</span>
      ) : null}
    </>
  );

  return showDetails ? (
    <Link href="/leave/approvals" className={className}>
      {content}
    </Link>
  ) : (
    <div className={className}>{content}</div>
  );
}

export default function DashboardPage() {
  const { user } = useAuth();
  const canManageLeave = user ? canManageEmployees(user.role) : false;
  const isEmployeeDashboard = user?.role === ROLES.EMPLOYEE || user?.role === ROLES.INTERN;
  const canShowAttendance = Boolean(user && roleCanPunchInOut(user.role));
  const { today: todayAttendance, loading: attendanceLoading } = useTodayAttendance();
  const weekAttendance = useWeekAttendance(canManageLeave);
  const hrSummary = useHrSummary(canManageLeave);
  const leaveSummary = useMyLeaveSummary(isEmployeeDashboard);
  const [leaveDate, setLeaveDate] = useState(formatIsoDate());
  const [onLeave, setOnLeave] = useState<OnLeaveEmployee[]>([]);
  const [totalEmployees, setTotalEmployees] = useState(0);
  const [onLeaveLoading, setOnLeaveLoading] = useState(true);
  const [onLeaveError, setOnLeaveError] = useState<string | null>(null);
  const [unapprovedAbsence, setUnapprovedAbsence] = useState<UnapprovedAbsenceEmployee[]>([]);
  const [unapprovedAbsenceFetchedDate, setUnapprovedAbsenceFetchedDate] = useState<string | null>(
    null,
  );
  const [, setUnapprovedAbsenceError] = useState<string | null>(null);
  const [companyHolidays, setCompanyHolidays] = useState<CompanyHoliday[]>(COMPANY_HOLIDAYS_2026);
  const [holidaysUsingFallback, setHolidaysUsingFallback] = useState(false);
  const [holidaysLoading, setHolidaysLoading] = useState(true);
  const [announcementsLoading, setAnnouncementsLoading] = useState(true);
  const holidayYear = 2026;
  const birthdayLeaveEmployees = onLeave.filter(
    (employee) => employee.leaveType.toLowerCase() === "birthday",
  );
  const otherLeaveEmployees = onLeave.filter(
    (employee) => employee.leaveType.toLowerCase() !== "birthday",
  );
  const canFetchUnapprovedAbsence = canManageLeave && Boolean(user?.sheetRow);
  const unapprovedAbsenceLoading =
    canFetchUnapprovedAbsence && unapprovedAbsenceFetchedDate !== leaveDate;
  const onLeaveSectionLoading = Boolean(user?.sheetRow) && onLeaveLoading;
  const overviewLoading =
    onLeaveSectionLoading ||
    unapprovedAbsenceLoading ||
    holidaysLoading ||
    announcementsLoading ||
    (canShowAttendance && attendanceLoading);
  const handleAnnouncementsLoadingChange = useCallback((loading: boolean) => {
    setAnnouncementsLoading(loading);
  }, []);
  const upcomingHolidays = [...companyHolidays]
    .filter((holiday) => holiday.date >= formatIsoDate())
    .sort((left, right) => left.date.localeCompare(right.date));

  useEffect(() => {
    if (!user?.sheetRow) return;

    let cancelled = false;
    const onLeaveUrl = canManageLeave
      ? `/api/dashboard/on-leave?date=${encodeURIComponent(leaveDate)}`
      : "/api/dashboard/on-leave";
    void fetch(onLeaveUrl, {
      cache: "no-store",
    })
      .then(async (response) => {
        const data = await readResponseJson<{
          success?: boolean;
          message?: string;
          employees?: OnLeaveEmployee[];
          totalEmployees?: number;
        }>(response, "fetch");
        if (!response.ok || !data.success) {
          throw new Error(data.message ?? "Failed to load employees on leave");
        }
        return {
          employees: data.employees ?? [],
          totalEmployees: data.totalEmployees ?? 0,
        };
      })
      .then(({ employees, totalEmployees: total }) => {
        if (cancelled) return;
        setOnLeave(employees);
        setTotalEmployees(total);
        setOnLeaveError(null);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setOnLeave([]);
        setTotalEmployees(0);
        setOnLeaveError(toUserFacingFetchError(error));
      })
      .finally(() => {
        if (!cancelled) setOnLeaveLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [canManageLeave, leaveDate, user?.sheetRow]);

  useEffect(() => {
    if (!canFetchUnapprovedAbsence) return;

    let cancelled = false;

    const load = () => {
      void fetch(`/api/dashboard/unapproved-absence?date=${encodeURIComponent(leaveDate)}`, {
        cache: "no-store",
      })
        .then(async (response) => {
          const data = await readResponseJson<{
            success?: boolean;
            message?: string;
            employees?: UnapprovedAbsenceEmployee[];
          }>(response, "fetch");
          if (!response.ok || !data.success) {
            throw new Error(data.message ?? "Failed to load unapproved absences");
          }
          return data.employees ?? [];
        })
        .then((employees) => {
          if (cancelled) return;
          setUnapprovedAbsence(employees);
          setUnapprovedAbsenceError(null);
          setUnapprovedAbsenceFetchedDate(leaveDate);
        })
        .catch((error: unknown) => {
          if (cancelled) return;
          setUnapprovedAbsence([]);
          setUnapprovedAbsenceError(toUserFacingFetchError(error));
          setUnapprovedAbsenceFetchedDate(leaveDate);
        });
    };

    load();

    // Refresh when the tab becomes visible again (no continuous polling —
    // a 20s interval was repeatedly hitting this API and burning quotas).
    const onVisible = () => {
      if (document.visibilityState === "visible") load();
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [canFetchUnapprovedAbsence, leaveDate]);

  useEffect(() => {
    let cancelled = false;
    void fetch(`/api/company-holidays?year=${holidayYear}`, { cache: "no-store" })
      .then(async (response) => {
        const data = await readResponseJson<{
          success?: boolean;
          holidays?: CompanyHoliday[];
        }>(response, "fetch");
        if (!response.ok || !data.success) {
          throw new Error("Failed to load company holidays");
        }
        return data.holidays ?? [];
      })
      .then((holidays) => {
        if (!cancelled) {
          setCompanyHolidays(holidays);
          setHolidaysUsingFallback(false);
        }
      })
      .catch(() => {
        // Keep the seeded holiday list when the remote sheet is temporarily unavailable.
        if (!cancelled) setHolidaysUsingFallback(true);
      })
      .finally(() => {
        if (!cancelled) setHolidaysLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [holidayYear]);

  // Company "leave" holidays = office closed. date → holiday name.
  const officeClosedByDate = new Map(
    companyHolidays
      .filter((holiday) => holiday.type === "leave")
      .map((holiday) => [holiday.date, holiday.name] as const),
  );
  const officeClosedDates = new Set(officeClosedByDate.keys());
  const todayAbsentCount = leaveDate === formatIsoDate() ? unapprovedAbsence.length : 0;

  const whosOutDate = canManageLeave ? leaveDate : formatIsoDate();
  // Weekends and office-closed holidays: nobody is expected at work, so "Everyone is
  // available" and the availability bar would be misleading there.
  const selectedDay = getDayStatus(whosOutDate, officeClosedByDate);
  const todayStatus = getDayStatus(formatIsoDate(), officeClosedByDate);
  const teamIn = Math.max(0, totalEmployees - onLeave.length);
  const teamAvailability = totalEmployees > 0 ? (teamIn / totalEmployees) * 100 : 100;

  const whosOutCard = (
    <DashboardPanel
      className="lg:col-span-7"
      icon={<Users className="size-5" />}
      iconClassName="bg-ex-chip-warning-bg text-ex-chip-warning-fg"
      title={canManageLeave && leaveDate !== formatIsoDate() ? "Who’s Out" : "Who’s Out Today"}
      subtitle={
        selectedDay.nonWorking
          ? `${selectedDay.label} · ${displayDate(whosOutDate)}`
          : `Approved leave for ${displayDate(whosOutDate)}`
      }
      action={
        <div className="flex flex-col items-end gap-2">
          {canManageLeave ? (
            <Input
              type="date"
              value={leaveDate}
              onChange={(event) => {
                setOnLeaveLoading(true);
                setUnapprovedAbsenceFetchedDate(null);
                setLeaveDate(event.target.value);
              }}
              className="h-9 w-40"
              aria-label="Select leave date"
            />
          ) : null}
          {overviewLoading ? (
            <div className="bg-ex-surface h-6 w-20 animate-pulse rounded-full" />
          ) : (
            <div className="flex flex-wrap justify-end gap-2">
              {selectedDay.nonWorking && onLeave.length === 0 ? (
                <Badge variant={selectedDay.kind === "holiday" ? "accent" : "default"}>
                  {selectedDay.label}
                </Badge>
              ) : (
                <>
                  <Badge variant={onLeave.length > 0 ? "warning" : "default"}>
                    {onLeave.length} on leave
                  </Badge>
                  {canManageLeave ? (
                    <Badge variant={birthdayLeaveEmployees.length > 0 ? "accent" : "default"}>
                      {birthdayLeaveEmployees.length} birthday
                    </Badge>
                  ) : null}
                </>
              )}
            </div>
          )}
        </div>
      }
    >
      <div className={cn(DASHBOARD_PANEL_BODY, "flex flex-col gap-4")}>
        <div className="min-h-0 flex-1 overflow-y-auto pr-1">
          {onLeaveError ? (
            <p className="border-ex-banner-danger-border bg-ex-banner-danger-bg text-ex-banner-danger-fg w-full rounded-lg border px-4 py-3 text-sm">
              {onLeaveError}
            </p>
          ) : overviewLoading ? (
            <div className="grid h-full gap-3">
              {[0, 1, 2].map((item) => (
                <div
                  key={item}
                  className="border-ex-border bg-ex-surface min-h-14 animate-pulse rounded-xl border"
                />
              ))}
            </div>
          ) : onLeave.length === 0 ? (
            selectedDay.nonWorking ? (
              <div className="border-ex-border bg-ex-surface/40 flex h-full flex-col items-center justify-center rounded-xl border border-dashed px-6 text-center">
                <div className="bg-ex-elevated text-ex-muted mx-auto flex size-12 items-center justify-center rounded-full">
                  <CalendarDays className="size-5" aria-hidden />
                </div>
                <p className="text-ex-primary mt-3 font-medium">
                  {selectedDay.kind === "holiday"
                    ? `Office closed${selectedDay.holidayName ? ` — ${selectedDay.holidayName}` : ""}`
                    : "Weekend — no work scheduled"}
                </p>
                <p className="text-ex-muted mt-1 text-sm">
                  {selectedDay.weekday}, {displayDate(whosOutDate)}. Nobody is expected at work, so
                  there is no leave or availability to show.
                </p>
              </div>
            ) : (
              <div className="border-ex-border bg-ex-surface/40 flex h-full flex-col items-center justify-center rounded-xl border border-dashed px-6 text-center">
                <div className="bg-ex-elevated text-ex-muted mx-auto flex size-12 items-center justify-center rounded-full text-xl">
                  ✓
                </div>
                <p className="text-ex-primary mt-3 font-medium">Everyone is available</p>
                <p className="text-ex-muted mt-1 text-sm">
                  No accepted leave records for {displayDate(whosOutDate)}.
                </p>
              </div>
            )
          ) : (
            <div className="space-y-5">
              {birthdayLeaveEmployees.length > 0 ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <p className="text-ex-primary text-sm font-semibold">Birthday leave</p>
                    <Badge variant="accent">{birthdayLeaveEmployees.length}</Badge>
                  </div>
                  <div className="divide-ex-border border-ex-border divide-y overflow-hidden rounded-xl border">
                    {birthdayLeaveEmployees.map((employee) => (
                      <LeaveEmployeeCard
                        key={employee.id}
                        employee={employee}
                        birthday
                        showDetails={canManageLeave}
                      />
                    ))}
                  </div>
                </div>
              ) : null}

              {otherLeaveEmployees.length > 0 ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <p className="text-ex-primary text-sm font-semibold">
                      {canManageLeave ? "Other leave" : "On leave"}
                    </p>
                    <Badge variant="default">{otherLeaveEmployees.length}</Badge>
                  </div>
                  <div className="divide-ex-border border-ex-border divide-y overflow-hidden rounded-xl border">
                    {otherLeaveEmployees.map((employee) => (
                      <LeaveEmployeeCard
                        key={employee.id}
                        employee={employee}
                        showDetails={canManageLeave}
                      />
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          )}
        </div>

        {totalEmployees > 0 && !overviewLoading && !onLeaveError && !selectedDay.nonWorking ? (
          <div className="shrink-0">
            <div className="flex items-center justify-between text-sm">
              <span className="text-ex-muted">Team availability</span>
              <span className="text-ex-primary font-semibold tabular-nums">
                {teamIn} of {totalEmployees} in
              </span>
            </div>
            <div className="bg-ex-border mt-2 h-1.5 overflow-hidden rounded-full">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#2563eb] to-[#0ea5e9] transition-[width] duration-700"
                style={{ width: `${teamAvailability}%` }}
              />
            </div>
          </div>
        ) : null}
      </div>
    </DashboardPanel>
  );

  const firstName = user?.name?.trim().split(/\s+/)[0] || "there";
  const todayIso = formatIsoDate();
  const presentToday = weekAttendance.counts[todayIso]?.present ?? 0;
  const presentPercent = totalEmployees > 0 ? Math.round((presentToday / totalEmployees) * 100) : 0;
  const halfDayCount = onLeave.filter(
    (employee) => leaveDurationMeta(employee.duration).kind !== "full",
  ).length;
  const pendingApprovals =
    hrSummary.summary.pendingLeave +
    hrSummary.summary.pendingCancellations +
    hrSummary.summary.pendingOvertime;
  const absentNames = unapprovedAbsence.map((employee) => employee.employeeName);

  const todayQuiet = todayStatus.nonWorking && presentToday === 0;

  let headerSubtitle = formatLongDate();
  if (todayQuiet && !todayAttendance?.hasPunchedIn) {
    headerSubtitle +=
      todayStatus.kind === "holiday"
        ? ` · office closed${todayStatus.holidayName ? ` (${todayStatus.holidayName})` : ""}`
        : " · weekend";
  } else if (isEmployeeDashboard && canShowAttendance && !attendanceLoading) {
    headerSubtitle += todayAttendance?.hasPunchedIn
      ? ` · punched in at ${todayAttendance.punchIn}`
      : " · not punched in yet";
  } else if (canManageLeave && !weekAttendance.loading && totalEmployees > 0) {
    headerSubtitle += ` · ${presentToday} of ${totalEmployees} employees present`;
  }

  return (
    <div className="space-y-4">
      <DashboardHeader
        name={firstName}
        subtitle={headerSubtitle}
        actions={
          isEmployeeDashboard ? (
            <>
              <HeaderActionLink
                href="/complaints"
                icon={<HelpCircle className="size-4" aria-hidden />}
              >
                Help Desk
              </HeaderActionLink>
            </>
          ) : canManageLeave ? (
            <>
              <HeaderActionLink
                href="/employee/new"
                variant="primary"
                icon={<Plus className="size-4" aria-hidden />}
              >
                Add employee
              </HeaderActionLink>
              <HeaderActionLink
                href="/notifications/announcements"
                icon={<Megaphone className="size-4" aria-hidden />}
              >
                Publish announcement
              </HeaderActionLink>
            </>
          ) : null
        }
      />

      <DashboardAnnouncements
        loading={overviewLoading}
        onLoadingChange={handleAnnouncementsLoadingChange}
      />

      {canManageLeave ? (
        <section className="grid grid-cols-2 gap-4 lg:grid-cols-5" aria-label="Today at a glance">
          <SummaryTile
            href="/employee/attendance"
            tone="blue"
            icon={<Users className="size-4" />}
            label="Present today"
            value={todayQuiet ? "—" : presentToday}
            valueSuffix={!todayQuiet && totalEmployees > 0 ? `/${totalEmployees}` : undefined}
            chip={!todayQuiet && totalEmployees > 0 ? `${presentPercent}%` : undefined}
            chipTone="teal"
            progress={todayQuiet ? undefined : presentPercent}
            hint={todayQuiet ? todayStatus.label : undefined}
            loading={weekAttendance.loading || overviewLoading}
          />
          <SummaryTile
            href="/leave/approvals"
            tone="peach"
            icon={<CalendarDays className="size-4" />}
            label={leaveDate !== todayIso ? "On leave" : "On leave today"}
            value={onLeave.length}
            chip={halfDayCount > 0 ? `${halfDayCount} half day` : undefined}
            chipTone="blue"
            hint={
              selectedDay.nonWorking && onLeave.length === 0
                ? selectedDay.label
                : `of ${totalEmployees} employees`
            }
            loading={overviewLoading}
          />
          <SummaryTile
            href="/employee/attendance"
            tone="amber"
            icon={<AlertTriangle className="size-4" />}
            label={leaveDate !== todayIso ? "No punch-in" : "No punch-in today"}
            value={unapprovedAbsence.length}
            chip={unapprovedAbsence.length > 0 ? "Check now" : undefined}
            chipTone="amber"
            hint={
              unapprovedAbsence.length === 0
                ? selectedDay.nonWorking
                  ? selectedDay.label
                  : "Everyone has punched in"
                : `${absentNames.slice(0, 2).join(", ")}${absentNames.length > 2 ? ` +${absentNames.length - 2}` : ""}`
            }
            loading={overviewLoading}
          />
          <SummaryTile
            href="/leave/approvals"
            tone="teal"
            icon={<CheckCircle2 className="size-4" />}
            label="Pending approvals"
            value={pendingApprovals}
            chip={pendingApprovals > 0 ? "Review" : undefined}
            chipTone="blue"
            hint={`${hrSummary.summary.pendingLeave} leave · ${hrSummary.summary.pendingOvertime} overtime${
              hrSummary.summary.pendingCancellations > 0
                ? ` · ${hrSummary.summary.pendingCancellations} cancel`
                : ""
            }`}
            loading={hrSummary.loading}
          />
          <SummaryTile
            href="/employee/expenses"
            tone="rose"
            icon={<Wallet className="size-4" />}
            label="Expenses due"
            value={formatCompactRupees(hrSummary.summary.expensesPendingAmount)}
            chip={
              hrSummary.summary.expensesPendingCount > 0
                ? `${hrSummary.summary.expensesPendingCount} pending`
                : undefined
            }
            chipTone="rose"
            hint="This month"
            loading={hrSummary.loading}
          />
        </section>
      ) : null}

      {isEmployeeDashboard ? (
        <>
          <section className="grid gap-4 lg:grid-cols-12 lg:items-stretch">
            <AttendanceWidget className="h-full lg:col-span-7" loading={overviewLoading} />
            <LeaveBalanceCard
              className="lg:col-span-5"
              balances={leaveSummary.balances}
              loading={leaveSummary.loading}
              error={leaveSummary.leaveError}
            />
          </section>

          <section className="grid gap-4 lg:grid-cols-12 lg:items-stretch">
            {whosOutCard}
            <UpcomingEventsCard
              className="lg:col-span-5"
              holidays={upcomingHolidays}
              holidaysLoading={holidaysLoading}
              holidaysUsingFallback={holidaysUsingFallback}
            />
          </section>

          <section className="grid gap-4 lg:grid-cols-12 lg:items-stretch">
            <WeeklyHoursCard className="lg:col-span-7" />
            <MyRequestsCard
              className="lg:col-span-5"
              applications={leaveSummary.applications}
              overtime={leaveSummary.overtime}
              loading={leaveSummary.loading}
              error={leaveSummary.leaveError ?? leaveSummary.overtimeError}
            />
          </section>
        </>
      ) : (
        <>
          <section className="grid gap-4 lg:grid-cols-12 lg:items-stretch">
            {whosOutCard}
            <UpcomingEventsCard
              className="lg:col-span-5"
              holidays={upcomingHolidays}
              holidaysLoading={holidaysLoading}
              holidaysUsingFallback={holidaysUsingFallback}
            />
          </section>

          {canManageLeave ? (
            <section className="grid gap-4">
              <AttendanceWeekCard
                days={weekAttendance.days}
                counts={weekAttendance.counts}
                loading={weekAttendance.loading}
                error={weekAttendance.error}
                totalEmployees={totalEmployees}
                holidayDates={officeClosedDates}
                todayAbsent={todayAbsentCount}
              />
            </section>
          ) : null}
        </>
      )}
      {/* <section>
        <Card>
          <CardHeader>
            <CardTitle>Approval queue</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <DataTable
              rows={approvals}
              columns={[
                { key: "item", header: "Item" },
                { key: "owner", header: "Routed to" },
                {
                  key: "status",
                  header: "Status",
                  render: (r) => <Badge variant="warning">{r.status}</Badge>,
                },
              ]}
            />
          </CardContent>
        </Card>
      </section> */}
    </div>
  );
}
