"use client";

import { useEffect, useState } from "react";

import { readResponseJson } from "@/lib/api/read-response-json";

export type HrSummary = {
  pendingLeave: number;
  pendingCancellations: number;
  pendingOvertime: number;
  expensesPendingCount: number;
  expensesPendingAmount: number;
};

const EMPTY: HrSummary = {
  pendingLeave: 0,
  pendingCancellations: 0,
  pendingOvertime: 0,
  expensesPendingCount: 0,
  expensesPendingAmount: 0,
};

async function fetchJson<T>(url: string): Promise<T | null> {
  try {
    const response = await fetch(url, { cache: "no-store", credentials: "include" });
    const data = await readResponseJson<T & { success?: boolean }>(response, "fetch");
    return response.ok && data.success ? data : null;
  } catch {
    return null;
  }
}

/** Counts for the HR summary tiles. Each source fails independently and falls back to zero. */
export function useHrSummary(enabled: boolean) {
  const [summary, setSummary] = useState<HrSummary>(EMPTY);
  const [loading, setLoading] = useState(enabled);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;

    const now = new Date();
    const expensesUrl = `/api/expenses?year=${now.getFullYear()}&month=${now.getMonth() + 1}`;

    void Promise.all([
      fetchJson<{ applications?: unknown[] }>("/api/employee/leaves/approvals?status=Applied"),
      fetchJson<{ applications?: unknown[] }>(
        "/api/employee/leaves/approvals?status=Cancellation%20Requested",
      ),
      fetchJson<{ requests?: Array<{ status: string }> }>("/api/attendance/overtime-requests"),
      fetchJson<{
        summary?: { pendingCount?: number; defaultTotal?: number; recurringTotal?: number };
      }>(expensesUrl),
    ])
      .then(([leave, cancellations, overtime, expenses]) => {
        if (cancelled) return;
        setSummary({
          pendingLeave: leave?.applications?.length ?? 0,
          pendingCancellations: cancellations?.applications?.length ?? 0,
          pendingOvertime: (overtime?.requests ?? []).filter(
            (request) => request.status.trim().toLowerCase() === "pending",
          ).length,
          expensesPendingCount: expenses?.summary?.pendingCount ?? 0,
          expensesPendingAmount:
            (expenses?.summary?.defaultTotal ?? 0) + (expenses?.summary?.recurringTotal ?? 0),
        });
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [enabled]);

  return { summary, loading };
}
