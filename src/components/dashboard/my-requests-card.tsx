import Link from "next/link";
import { FileText } from "lucide-react";

import {
  DashboardPanel,
  DashboardPanelEmpty,
  DashboardPanelSkeleton,
  DASHBOARD_PANEL_BODY,
} from "@/components/dashboard/dashboard-panel";
import { Badge } from "@/components/ui/badge";
import type { MyLeaveApplication, MyOvertimeRequest } from "@/hooks/use-my-leave-summary";
import { formatLeaveDurationDisplay } from "@/lib/attendance/leave-display";
import { parseLeaveDisplayDate } from "@/lib/attendance/leave-range-display";
import { cn } from "@/lib/utils";

const MAX_REQUESTS = 6;

type RequestItem = {
  key: string;
  kind: "leave" | "overtime";
  title: string;
  meta: string;
  status: string;
  href: string;
  sortTime: number;
};

function statusMeta(status: string): {
  label: string;
  variant: "default" | "success" | "warning" | "danger";
} {
  const normalized = status.trim().toLowerCase();
  if (normalized === "accepted" || normalized === "approved") {
    return { label: "Approved", variant: "success" };
  }
  if (normalized === "applied") return { label: "Applied", variant: "warning" };
  if (normalized === "pending") return { label: "Pending", variant: "warning" };
  if (normalized === "cancellation requested") {
    return { label: "Cancel requested", variant: "warning" };
  }
  if (normalized === "rejected") return { label: "Rejected", variant: "danger" };
  if (normalized === "cancelled") return { label: "Cancelled", variant: "default" };
  return { label: status.trim() || "—", variant: "default" };
}

function leaveTypeLabel(leaveType: string): string {
  const normalized = leaveType.trim().toLowerCase();
  if (!normalized) return "Leave";
  return `${normalized.charAt(0).toUpperCase()}${normalized.slice(1)} leave`;
}

function parseDateTime(value: string): number {
  const first = value.split(" - ")[0]?.trim() ?? "";
  const display = parseLeaveDisplayDate(first);
  if (display) return display.getTime();
  const parsed = new Date(first);
  return Number.isNaN(parsed.getTime()) ? 0 : parsed.getTime();
}

function formatShortDate(value: string): string {
  const time = parseDateTime(value);
  if (!time) return value;
  return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short" }).format(
    new Date(time),
  );
}

function leaveDateRange(value: string): string {
  const parts = value.split(" - ");
  if (parts.length < 2) return formatShortDate(value);
  return `${formatShortDate(parts[0])} – ${formatShortDate(parts[parts.length - 1])}`;
}

function buildRequests(
  applications: MyLeaveApplication[],
  overtime: MyOvertimeRequest[],
): RequestItem[] {
  const leaveItems: RequestItem[] = applications.map((application) => ({
    key: `leave-${application.id}`,
    kind: "leave",
    title: leaveTypeLabel(application.leaveType),
    meta: `${leaveDateRange(application.date)} · ${formatLeaveDurationDisplay(application.duration)}`,
    status: application.status,
    href: "/leave",
    sortTime: parseDateTime(application.date),
  }));

  const overtimeItems: RequestItem[] = overtime.map((request) => ({
    key: `overtime-${request.id}`,
    kind: "overtime",
    title: "Overtime",
    meta: `${formatShortDate(request.date)} · ${request.overtime || "—"}`,
    status: request.status,
    href: "/employee/overtime",
    sortTime: parseDateTime(request.date),
  }));

  return [...leaveItems, ...overtimeItems]
    .sort((left, right) => right.sortTime - left.sortTime)
    .slice(0, MAX_REQUESTS);
}

export function MyRequestsCard({
  applications,
  overtime,
  loading,
  error,
  className,
}: {
  applications: MyLeaveApplication[];
  overtime: MyOvertimeRequest[];
  loading: boolean;
  error: string | null;
  className?: string;
}) {
  const items = buildRequests(applications, overtime);

  return (
    <DashboardPanel
      className={className}
      icon={<FileText className="size-5" />}
      title="My Requests"
      subtitle="Leave and overtime status"
      action={
        <Link href="/leave" className="text-ex-secondary text-sm font-semibold hover:underline">
          View all
        </Link>
      }
    >
      {loading ? (
        <DashboardPanelSkeleton rows={3} />
      ) : error && items.length === 0 ? (
        <DashboardPanelEmpty icon="!" title="Requests unavailable" description={error} />
      ) : items.length === 0 ? (
        <DashboardPanelEmpty
          icon={<FileText className="size-5" />}
          title="No requests yet"
          description="Your leave and overtime requests will appear here."
        />
      ) : (
        <ul
          className={cn(
            DASHBOARD_PANEL_BODY,
            "divide-ex-border border-ex-border divide-y overflow-y-auto rounded-xl border",
          )}
        >
          {items.map((item) => {
            const status = statusMeta(item.status);
            return (
              <li key={item.key}>
                <Link
                  href={item.href}
                  className="hover:bg-ex-surface group flex items-center gap-3 px-4 py-3 transition"
                >
                  <div
                    className={cn(
                      "flex size-9 shrink-0 items-center justify-center rounded-lg text-xs font-bold",
                      item.kind === "leave"
                        ? "bg-ex-chip-warning-bg text-ex-chip-warning-fg"
                        : "bg-ex-chip-info-bg text-ex-chip-info-fg",
                    )}
                    aria-hidden
                  >
                    {item.kind === "leave" ? "L" : "OT"}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-ex-primary group-hover:text-ex-secondary truncate text-sm font-semibold transition">
                      {item.title}
                    </p>
                    <p className="text-ex-muted mt-0.5 truncate text-xs">{item.meta}</p>
                  </div>
                  <Badge variant={status.variant} className="shrink-0 whitespace-nowrap">
                    {status.label}
                  </Badge>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </DashboardPanel>
  );
}
