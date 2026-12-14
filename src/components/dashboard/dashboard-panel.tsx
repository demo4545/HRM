import type { ReactNode } from "react";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

/** Shared body height so dashboard cards don't jump while loading. */
export const DASHBOARD_PANEL_BODY = "h-80";

/** Standard dashboard card: icon tile + title/subtitle + optional right-hand action. */
export function DashboardPanel({
  icon,
  iconClassName,
  title,
  subtitle,
  action,
  children,
  className,
  bodyClassName,
}: {
  icon: ReactNode;
  iconClassName?: string;
  title: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <Card className={cn("flex h-full w-full flex-col overflow-hidden", className)}>
      <CardHeader className="bg-ex-surface/40 flex flex-row items-center justify-between gap-3 sm:gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <div
            className={cn(
              "bg-ex-secondary/12 text-ex-secondary flex size-10 shrink-0 items-center justify-center rounded-xl",
              iconClassName,
            )}
          >
            {icon}
          </div>
          <div className="min-w-0">
            <CardTitle className="text-balance">{title}</CardTitle>
            {subtitle ? <p className="text-ex-muted mt-0.5 text-sm">{subtitle}</p> : null}
          </div>
        </div>
        {action ? <div className="shrink-0">{action}</div> : null}
      </CardHeader>
      <CardContent className={cn("flex flex-1 flex-col p-5", bodyClassName)}>
        {children}
      </CardContent>
    </Card>
  );
}

export function DashboardPanelSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className={cn("grid gap-3", DASHBOARD_PANEL_BODY)}>
      {Array.from({ length: rows }, (_, index) => (
        <div
          key={index}
          className="border-ex-border bg-ex-surface h-full min-h-16 animate-pulse rounded-xl border"
        />
      ))}
    </div>
  );
}

export function DashboardPanelEmpty({
  title,
  description,
  icon = "✓",
}: {
  title: string;
  description: string;
  icon?: ReactNode;
}) {
  return (
    <div
      className={cn(
        "border-ex-border bg-ex-surface/40 flex flex-col items-center justify-center rounded-xl border border-dashed px-6 text-center",
        DASHBOARD_PANEL_BODY,
      )}
    >
      <div className="bg-ex-elevated text-ex-muted mx-auto flex size-12 items-center justify-center rounded-full text-xl">
        {icon}
      </div>
      <p className="text-ex-primary mt-3 font-medium">{title}</p>
      <p className="text-ex-muted mt-1 text-sm">{description}</p>
    </div>
  );
}
