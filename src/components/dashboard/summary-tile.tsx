import Link from "next/link";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

type Tone = "blue" | "peach" | "amber" | "teal" | "rose";

const TONES: Record<Tone, string> = {
  blue: "bg-ex-chip-info-bg text-ex-chip-info-fg",
  peach: "bg-ex-chip-accent-bg text-ex-chip-accent-fg",
  amber: "bg-ex-chip-warning-bg text-ex-chip-warning-fg",
  teal: "bg-ex-chip-success-bg text-ex-chip-success-fg",
  rose: "bg-ex-chip-danger-bg text-ex-chip-danger-fg",
};

/** HR summary tile: icon · label, big value with optional chip, small hint and optional progress. */
export function SummaryTile({
  icon,
  tone,
  label,
  value,
  valueSuffix,
  chip,
  chipTone = "blue",
  hint,
  progress,
  loading,
  href,
}: {
  icon: ReactNode;
  tone: Tone;
  label: string;
  value: ReactNode;
  valueSuffix?: string;
  chip?: string;
  chipTone?: Tone;
  hint?: ReactNode;
  /** 0–100 */
  progress?: number;
  loading?: boolean;
  /** Makes the whole tile a link. */
  href?: string;
}) {
  const tile = (
    <div className="border-ex-border bg-ex-elevated/80 flex h-full min-w-0 flex-col justify-between gap-2 rounded-2xl border p-4 shadow-sm backdrop-blur-xl dark:shadow-none">
      <div className="flex items-center gap-2.5">
        <div
          className={cn("flex size-9 shrink-0 items-center justify-center rounded-xl", TONES[tone])}
        >
          {icon}
        </div>
        <p className="text-ex-muted min-w-0 text-sm leading-tight">{label}</p>
      </div>

      {loading ? (
        <div className="bg-ex-surface h-8 w-20 animate-pulse rounded-md" />
      ) : (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <p className="text-ex-primary text-3xl leading-none font-bold tabular-nums">
            {value}
            {valueSuffix ? (
              <span className="text-ex-muted text-lg font-medium">{valueSuffix}</span>
            ) : null}
          </p>
          {chip ? (
            <span
              className={cn(
                "rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap",
                TONES[chipTone],
              )}
            >
              {chip}
            </span>
          ) : null}
        </div>
      )}

      {progress != null && !loading ? (
        <div className="bg-ex-border h-1.5 overflow-hidden rounded-full">
          <div
            className="h-full rounded-full bg-gradient-to-r from-[#2563eb] to-[#0ea5e9]"
            style={{ width: `${Math.max(0, Math.min(100, progress))}%` }}
          />
        </div>
      ) : null}
      {hint ? <p className="text-ex-muted truncate text-xs">{hint}</p> : null}
    </div>
  );

  return href ? (
    <Link
      href={href}
      className="focus-visible:ring-ex-ring block h-full rounded-2xl transition hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:outline-none"
    >
      {tile}
    </Link>
  ) : (
    tile
  );
}
