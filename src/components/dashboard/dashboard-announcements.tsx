"use client";

import { readResponseJson } from "@/lib/api/read-response-json";
import Link from "next/link";
import { Megaphone } from "lucide-react";
import { useEffect, useState } from "react";

import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/contexts/auth-provider";
import { canManageEmployees } from "@/lib/auth/roles";
import { cn } from "@/lib/utils";

type AnnouncementCategory = "general" | "office_leave" | "important";

type DashboardAnnouncement = {
  id: string;
  title: string;
  message: string;
  category: AnnouncementCategory;
  authorName: string;
  createdAt: string;
};

/** Newest first; the banner shows the latest one and counts the rest as "+N more". */
const DASHBOARD_ANNOUNCEMENT_LIMIT = 10;

function categoryLabel(category: AnnouncementCategory): string {
  if (category === "office_leave") return "Office Leave";
  if (category === "important") return "Important";
  return "Announcement";
}

function normalizeMessage(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

const BANNER_BASE =
  "border-ex-border bg-ex-elevated/80 flex min-h-14 w-full items-center gap-3 rounded-2xl border px-3 py-2 shadow-sm backdrop-blur-xl sm:px-4 dark:shadow-none";

function BannerIcon() {
  return (
    <div className="bg-ex-chip-accent-bg text-ex-chip-accent-fg flex size-9 shrink-0 items-center justify-center rounded-xl">
      <Megaphone className="size-4" aria-hidden />
    </div>
  );
}

const ACTION_LINK =
  "text-ex-secondary shrink-0 text-sm font-semibold underline-offset-2 hover:underline";

/**
 * Compact horizontal announcement banner shared by the Employee and HR / Super Admin dashboards:
 * icon · label · message · "+N more" · View all.
 */
export function DashboardAnnouncements({
  className,
  loading: externalLoading,
  onLoadingChange,
}: {
  className?: string;
  /** When true, keep the skeleton even if this section already finished fetching. */
  loading?: boolean;
  onLoadingChange?: (loading: boolean) => void;
}) {
  const { user } = useAuth();
  const canManage = user ? canManageEmployees(user.role) : false;
  const [announcements, setAnnouncements] = useState<DashboardAnnouncement[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    onLoadingChange?.(true);
    void fetch(`/api/announcements?limit=${DASHBOARD_ANNOUNCEMENT_LIMIT}&activeOnly=1`, {
      cache: "no-store",
      credentials: "include",
    })
      .then(async (response) => {
        const data = await readResponseJson<{
          success?: boolean;
          announcements?: DashboardAnnouncement[];
        }>(response, "fetch");
        if (!response.ok || !data.success) {
          throw new Error("Failed to load announcements");
        }
        return data.announcements ?? [];
      })
      .then((records) => {
        if (cancelled) return;
        setAnnouncements(records);
      })
      .catch(() => {
        if (cancelled) return;
        setAnnouncements([]);
      })
      .finally(() => {
        if (cancelled) return;
        setLoading(false);
        onLoadingChange?.(false);
      });

    return () => {
      cancelled = true;
    };
  }, [onLoadingChange]);

  const manageHref = "/notifications/announcements";
  const viewAllHref = canManage ? manageHref : "/notifications";
  const showLoading = externalLoading || loading;

  if (showLoading) {
    return (
      <section
        className={cn(BANNER_BASE, className)}
        aria-busy
        aria-live="polite"
        aria-label="Loading announcements"
      >
        <Skeleton className="size-9 shrink-0 rounded-xl" />
        <Skeleton className="h-6 w-28 shrink-0 rounded-full" />
        <Skeleton className="h-4 min-w-0 flex-1 rounded-md" />
        <Skeleton className="h-4 w-16 shrink-0 rounded-md" />
      </section>
    );
  }

  if (announcements.length === 0) {
    return (
      <section className={cn(BANNER_BASE, className)} aria-label="Announcements">
        <BannerIcon />
        <span className="bg-ex-chip-accent-bg text-ex-chip-accent-fg shrink-0 rounded-full px-3 py-1 text-xs font-semibold">
          Announcement
        </span>
        <p className="text-ex-muted min-w-0 flex-1 truncate text-sm">
          {canManage
            ? "No active notices. Publish one when you need to reach the team."
            : "No active company notices today. Check back later for updates."}
        </p>
        <Link href={canManage ? manageHref : viewAllHref} className={ACTION_LINK}>
          {canManage ? "Publish" : "View all"}
        </Link>
      </section>
    );
  }

  const latest = announcements[0];
  const message = normalizeMessage(latest.message);
  const moreCount = announcements.length - 1;

  return (
    <section className={cn(BANNER_BASE, className)} aria-label="Announcements">
      <BannerIcon />
      <span className="bg-ex-chip-accent-bg text-ex-chip-accent-fg shrink-0 rounded-full px-3 py-1 text-xs font-semibold whitespace-nowrap">
        {categoryLabel(latest.category)}
      </span>
      <p className="text-ex-primary line-clamp-2 min-w-0 flex-1 text-sm sm:line-clamp-1">
        <span className="font-semibold">{latest.title}</span>
        {message ? <span className="text-ex-muted"> — {message}</span> : null}
      </p>
      <div className="flex shrink-0 items-center gap-3">
        {moreCount > 0 ? (
          <span className="text-ex-muted hidden text-sm sm:inline">+{moreCount} more</span>
        ) : null}
        <Link href={viewAllHref} className={ACTION_LINK}>
          {canManage && moreCount === 0 ? "Manage" : "View all"}
        </Link>
      </div>
    </section>
  );
}
