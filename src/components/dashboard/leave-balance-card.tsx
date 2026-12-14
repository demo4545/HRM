import Link from "next/link";
import { CalendarDays } from "lucide-react";

import {
  DashboardPanel,
  DashboardPanelEmpty,
  DashboardPanelSkeleton,
} from "@/components/dashboard/dashboard-panel";
import type { MyLeaveBalances } from "@/hooks/use-my-leave-summary";

type BalanceTile = {
  key: string;
  label: string;
  value: number;
  hint: string;
  /** 0–1 share used to draw the progress bar. */
  ratio: number;
};

function buildTiles(balances: MyLeaveBalances): BalanceTile[] {
  const clamp = (value: number) => Math.max(0, Math.min(1, value));

  return [
    {
      key: "paid",
      label: "Paid leave",
      value: balances.paid.available,
      hint: `${balances.paid.used} used`,
      ratio: clamp(balances.paid.available / Math.max(1, balances.paid.accrued)),
    },
    {
      key: "casual",
      label: "Casual leave",
      value: balances.casual.available,
      hint: "this quarter",
      ratio: clamp(balances.casual.available),
    },
    {
      key: "sick",
      label: "Sick leave",
      value: balances.sick.available,
      hint: "this quarter",
      ratio: clamp(balances.sick.available),
    },
    {
      key: "birthday",
      label: "Birthday leave",
      value: balances.birthday.available,
      hint: "available",
      ratio: clamp(balances.birthday.available),
    },
  ];
}

export function LeaveBalanceCard({
  balances,
  loading,
  error,
  className,
}: {
  balances: MyLeaveBalances | null;
  loading: boolean;
  error: string | null;
  className?: string;
}) {
  return (
    <DashboardPanel
      className={className}
      icon={<CalendarDays className="size-5" />}
      iconClassName="bg-ex-accent/15 text-ex-accent"
      title="Leave Balance"
      subtitle="Your current entitlements"
      action={
        <Link
          href="/leave"
          className="border-ex-border bg-ex-elevated/70 hover:bg-ex-elevated text-ex-primary inline-flex h-8 items-center rounded-lg border px-3 text-sm font-medium transition"
        >
          Apply
        </Link>
      }
    >
      {loading ? (
        <DashboardPanelSkeleton rows={4} />
      ) : error || !balances ? (
        <DashboardPanelEmpty
          icon="!"
          title="Leave balance unavailable"
          description={error ?? "We couldn't load your leave balance right now."}
        />
      ) : (
        <div className="grid h-full grid-cols-1 gap-3 sm:grid-cols-2">
          {buildTiles(balances).map((tile) => (
            <div
              key={tile.key}
              className="border-ex-border bg-ex-surface/35 flex flex-col justify-between rounded-xl border p-4"
            >
              <p className="text-ex-muted text-xs font-medium">{tile.label}</p>
              <div className="mt-2 flex items-end justify-between gap-2">
                <p className="text-ex-primary text-3xl leading-none font-semibold tabular-nums">
                  {tile.value}
                </p>
                <p className="text-ex-muted text-xs">{tile.hint}</p>
              </div>
              <div className="bg-ex-border mt-3 h-1.5 overflow-hidden rounded-full">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#2563eb] to-[#0ea5e9]"
                  style={{ width: `${Math.round(tile.ratio * 100)}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </DashboardPanel>
  );
}
