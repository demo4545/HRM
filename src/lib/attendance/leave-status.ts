export const LEAVE_STATUS = {
  APPLIED: "Applied",
  ACCEPTED: "Accepted",
  REJECTED: "Rejected",
  /** Employee asked HR to cancel an already-approved (future) leave. Still counts as approved leave. */
  CANCELLATION_REQUESTED: "Cancellation Requested",
  /** Withdrawn by the employee (while pending) or cancelled after HR approved the cancellation. */
  CANCELLED: "Cancelled",
} as const;

export type LeaveStatus = (typeof LEAVE_STATUS)[keyof typeof LEAVE_STATUS];

function normalizeStatus(status: string): string {
  return String(status ?? "")
    .trim()
    .toLowerCase();
}

export function isStatus(status: string, expected: LeaveStatus): boolean {
  return normalizeStatus(status) === expected.toLowerCase();
}

/**
 * Leave that HR has approved and that is still in force. A leave whose cancellation is
 * awaiting HR review remains approved until HR confirms the cancellation.
 */
export function isApprovedLeaveStatus(status: string): boolean {
  return (
    isStatus(status, LEAVE_STATUS.ACCEPTED) || isStatus(status, LEAVE_STATUS.CANCELLATION_REQUESTED)
  );
}

export function isActiveLeaveStatus(status: string): boolean {
  return isStatus(status, LEAVE_STATUS.APPLIED) || isApprovedLeaveStatus(status);
}

export function countsTowardLeaveQuota(status: string): boolean {
  return isActiveLeaveStatus(status);
}

export function isCancelledLeaveStatus(status: string): boolean {
  return isStatus(status, LEAVE_STATUS.CANCELLED);
}

/** Statuses whose reject-reason column actually holds the employee's cancellation reason. */
export function usesCancelReasonColumn(status: string): boolean {
  return isStatus(status, LEAVE_STATUS.CANCELLATION_REQUESTED) || isCancelledLeaveStatus(status);
}
