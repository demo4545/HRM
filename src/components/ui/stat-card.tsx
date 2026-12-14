import { cn } from "@/lib/utils";

export function StatCard({
  label,
  value,
  hint,
  className,
}: {
  label: string;
  value: string;
  hint?: string;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "ex-glass hover:border-ex-secondary/30 rounded-2xl border p-4 transition",
        className,
      )}
    >
      <p className="text-ex-muted text-xs font-medium tracking-wide uppercase">{label}</p>
      <p className="text-ex-primary mt-2 text-2xl font-semibold tabular-nums">{value}</p>
      {hint ? <p className="text-ex-muted mt-1 text-xs">{hint}</p> : null}
    </div>
  );
}
