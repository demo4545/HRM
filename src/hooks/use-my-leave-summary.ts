"use client";

import { useEffect, useState } from "react";

import { readResponseJson } from "@/lib/api/read-response-json";
import { toUserFacingFetchError } from "@/lib/api/user-facing-error";

export type MyLeaveBalance = {
  allocated: number;
  accrued: number;
  used: number;
  expired: number;
  available: number;
  remaining: number;
};

export type MyLeaveBalances = {
  paid: MyLeaveBalance;
  casual: MyLeaveBalance;
  sick: MyLeaveBalance;
  birthday: MyLeaveBalance;
};

export type MyLeaveApplication = {
  id: string;
  leaveType: string;
  date: string;
  duration: string;
  status: string;
  days?: number;
};

export type MyOvertimeRequest = {
  id: string;
  date: string;
  overtime: string;
  status: string;
};

type LeavesResponse = {
  success?: boolean;
  message?: string;
  paid?: MyLeaveBalance;
  casual?: MyLeaveBalance;
  sick?: MyLeaveBalance;
  birthday?: MyLeaveBalance;
  applications?: MyLeaveApplication[];
};

type OvertimeResponse = {
  success?: boolean;
  message?: string;
  requests?: MyOvertimeRequest[];
};

/**
 * Employee dashboard data: leave balances, leave applications and overtime requests.
 * Fetched once and shared by the Leave Balance and My Requests cards.
 */
export function useMyLeaveSummary(enabled: boolean) {
  const [balances, setBalances] = useState<MyLeaveBalances | null>(null);
  const [applications, setApplications] = useState<MyLeaveApplication[]>([]);
  const [overtime, setOvertime] = useState<MyOvertimeRequest[]>([]);
  const [loading, setLoading] = useState(enabled);
  const [leaveError, setLeaveError] = useState<string | null>(null);
  const [overtimeError, setOvertimeError] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled) return;

    let cancelled = false;

    const loadLeaves = fetch("/api/employee/leaves", { cache: "no-store" })
      .then(async (response) => {
        const data = await readResponseJson<LeavesResponse>(response, "fetch");
        if (!response.ok || !data.success) {
          throw new Error(data.message ?? "Failed to load leave balances");
        }
        return data;
      })
      .then((data) => {
        if (cancelled) return;
        if (data.paid && data.casual && data.sick && data.birthday) {
          setBalances({
            paid: data.paid,
            casual: data.casual,
            sick: data.sick,
            birthday: data.birthday,
          });
        }
        setApplications(data.applications ?? []);
        setLeaveError(null);
      })
      .catch((error: unknown) => {
        if (!cancelled) setLeaveError(toUserFacingFetchError(error));
      });

    const loadOvertime = fetch("/api/attendance/overtime-requests", { cache: "no-store" })
      .then(async (response) => {
        const data = await readResponseJson<OvertimeResponse>(response, "fetch");
        if (!response.ok || !data.success) {
          throw new Error(data.message ?? "Failed to load overtime requests");
        }
        return data.requests ?? [];
      })
      .then((requests) => {
        if (cancelled) return;
        setOvertime(requests);
        setOvertimeError(null);
      })
      .catch((error: unknown) => {
        if (!cancelled) setOvertimeError(toUserFacingFetchError(error));
      });

    void Promise.all([loadLeaves, loadOvertime]).finally(() => {
      if (!cancelled) setLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, [enabled]);

  return { balances, applications, overtime, loading, leaveError, overtimeError };
}
