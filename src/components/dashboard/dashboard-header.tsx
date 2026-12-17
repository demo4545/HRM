import Link from "next/link";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/** "Good morning" / "Good afternoon" / "Good evening" based on the viewer's local time. */
export function getGreeting(date: Date = new Date()): string {
  const hour = date.getHours();
  if (hour < 12) return "Good Morning";
  if (hour < 17) return "Good Afternoon";
  return "Good Evening";
}

/** "Friday, 11 December" */
export function formatLongDate(date: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(date);
}

const ACTION_BASE =
  "inline-flex h-10 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold whitespace-nowrap transition focus-visible:ring-2 focus-visible:ring-ex-ring focus-visible:outline-none";

/** Header action rendered as a link: primary = brand gradient, secondary = glass outline. */
export function HeaderActionLink({
  href,
  icon,
  variant = "secondary",
  children,
}: {
  href: string;
  icon?: ReactNode;
  variant?: "primary" | "secondary";
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      className={cn(
        ACTION_BASE,
        variant === "primary"
          ? "bg-gradient-to-r from-[#2563eb] to-[#0ea5e9] text-white shadow-md shadow-blue-500/25 hover:brightness-95"
          : "border-ex-border bg-ex-elevated/80 text-ex-primary hover:bg-ex-elevated border backdrop-blur-xl",
      )}
    >
      {icon}
      {children}
    </Link>
  );
}

/** Personalised greeting with a live subtitle, plus the role's quick actions on the right. */
export function DashboardHeader({
  name,
  subtitle,
  actions,
}: {
  name: string;
  subtitle: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0">
        <h1 className="text-ex-primary text-2xl font-bold tracking-tight sm:text-3xl">
          {getGreeting()}, {name}
        </h1>
        <p className="text-ex-muted mt-1 text-sm">{subtitle}</p>
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}
