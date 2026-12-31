import { ROLES } from "@/app/consts/common";
import { NOTIFICATION_TYPES } from "@/lib/notifications/types";
import type { NotificationToastItem } from "@/components/notifications/notification-toast";

type ToastPolicy = {
  show: boolean;
  variant: NotificationToastItem["variant"];
};

const APPROVED_TYPES = new Set<string>([
  NOTIFICATION_TYPES.LEAVE_APPROVED,
  NOTIFICATION_TYPES.COMPLAINT_APPROVED,
  NOTIFICATION_TYPES.CORRECTION_APPROVED,
]);

const REJECTED_TYPES = new Set<string>([
  NOTIFICATION_TYPES.LEAVE_REJECTED,
  NOTIFICATION_TYPES.LEAVE_CANCELLATION_REJECTED,
  NOTIFICATION_TYPES.COMPLAINT_REJECTED,
  NOTIFICATION_TYPES.CORRECTION_REJECTED,
]);

const SUBMITTED_TYPES = new Set<string>([
  NOTIFICATION_TYPES.LEAVE_SUBMITTED_EMPLOYEE,
  NOTIFICATION_TYPES.CORRECTION_SUBMITTED_EMPLOYEE,
]);

function isEmployee(role?: string): boolean {
  return role?.trim().toLowerCase() === ROLES.EMPLOYEE;
}

/** Policy for persisted notifications, including unread notifications replayed at employee login. */
export function getNotificationToastPolicy(type: string, role?: string, title = ""): ToastPolicy {
  if (!isEmployee(role)) return { show: false, variant: "default" };

  // LEAVE_CANCELLED is also used when an employee withdraws a pending leave,
  // so only classify it as approved when the stored title confirms a reviewed cancellation.
  if (type === NOTIFICATION_TYPES.LEAVE_CANCELLED && /cancellation approved/i.test(title)) {
    return { show: true, variant: "success" };
  }
  if (APPROVED_TYPES.has(type)) return { show: true, variant: "success" };
  if (REJECTED_TYPES.has(type)) return { show: true, variant: "error" };
  if (SUBMITTED_TYPES.has(type)) return { show: true, variant: "default" };

  // Other employee-facing notifications retain their normal toast behaviour.
  return { show: true, variant: "default" };
}

/**
 * Policy for direct page-level pushToast calls. Some approval pages display a local
 * confirmation toast in addition to creating the persisted notification. Suppress
 * those request lifecycle confirmations for HR/Super Admin as well, while keeping
 * unrelated form/API error and success feedback available to administrators.
 */
export function getDirectToastPolicy(title: string, body: string, role?: string): ToastPolicy {
  const text = `${title} ${body}`.toLowerCase();
  const isRequestLifecycleToast =
    /\b(leave|leaves|ticket|help desk|correction|attendance|cancellation|request|requests)\b/.test(
      text,
    ) &&
    /\b(submitted|submission|approved|approve|rejected|reject|cancelled|canceled|declined|accepted)\b/.test(
      text,
    );

  if (!isEmployee(role) && isRequestLifecycleToast) {
    return { show: false, variant: "default" };
  }

  return { show: true, variant: "default" };
}
