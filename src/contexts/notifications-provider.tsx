"use client";

import { readResponseJson } from "@/lib/api/read-response-json";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import {
  NotificationToastStack,
  type NotificationToastItem,
} from "@/components/notifications/notification-toast";
import { useAuth } from "@/contexts/auth-provider";
import { getDirectToastPolicy, getNotificationToastPolicy } from "@/lib/notifications/toast-policy";

type NotificationRecord = {
  id: string;
  title: string;
  body: string;
  href: string;
  read: boolean;
  createdAt: string;
  type: string;
  dedupeKey?: string;
};

type NotificationsContextValue = {
  unreadCount: number;
  notifications: NotificationRecord[];
  birthdayReminders: NotificationRecord[];
  loading: boolean;
  refresh: () => Promise<void>;
  markAsRead: (id: string) => Promise<boolean>;
  markAllAsRead: () => Promise<boolean>;
  pushToast: (toast: Omit<NotificationToastItem, "id"> & { id?: string }) => void;
};

/**
 * Returns a stable request identity for lifecycle notifications. The notification
 * repository keeps the full dedupe key, whose prefixes are created by each module
 * (leave, attendance correction, Help Desk, and leave cancellation).
 */
function getRequestLifecycleKey(item: NotificationRecord): string | null {
  const key = item.dedupeKey?.trim();
  if (!key) return null;

  const patterns: Array<[RegExp, string]> = [
    [/^leave_submitted_employee:([^:]+)/, "leave"],
    [/^leave_review:([^:]+)/, "leave"],
    [/^correction_submitted_employee:([^:]+)/, "attendance"],
    [/^correction_reviewed:([^:]+)/, "attendance"],
    [/^complaint_submitted:([^:]+)/, "helpdesk"],
    [/^complaint_reviewed:([^:]+)/, "helpdesk"],
    [/^leave_cancellation_review:([^:]+)/, "leave-cancellation"],
  ];

  for (const [pattern, moduleName] of patterns) {
    const match = key.match(pattern);
    if (match?.[1]) return `${moduleName}:${match[1]}`;
  }
  return null;
}

/** Keep only the newest unread lifecycle event for each request in a toast batch.
 * All notifications remain in notification history; this only affects toast replay.
 */
function latestRequestToasts(items: NotificationRecord[]): NotificationRecord[] {
  const latestByRequest = new Map<string, NotificationRecord>();
  const withoutRequestKey: NotificationRecord[] = [];

  for (const item of items) {
    const requestKey = getRequestLifecycleKey(item);
    if (!requestKey) {
      withoutRequestKey.push(item);
      continue;
    }

    const previous = latestByRequest.get(requestKey);
    const itemTime = Date.parse(item.createdAt) || 0;
    const previousTime = previous ? Date.parse(previous.createdAt) || 0 : -1;
    if (!previous || itemTime >= previousTime) latestByRequest.set(requestKey, item);
  }

  return [...withoutRequestKey, ...latestByRequest.values()].sort(
    (a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0),
  );
}

const NotificationsContext = createContext<NotificationsContextValue | null>(null);

const TOAST_AUTO_DISMISS_MS = 6_000;
const NOTIFICATION_POLL_INTERVAL_MS = 5_000;

async function fetchNotifications(): Promise<{
  notifications: NotificationRecord[];
  birthdayReminders: NotificationRecord[];
  unreadCount: number;
}> {
  const res = await fetch("/api/notifications", { cache: "no-store", credentials: "include" });
  const data = await readResponseJson<{
    success?: boolean;
    notifications?: NotificationRecord[];
    birthdayReminders?: NotificationRecord[];
    unreadCount?: number;
  }>(res, "fetch");

  if (!res.ok || !data.success) {
    throw new Error("Failed to load notifications");
  }

  const notifications = data.notifications ?? [];
  return {
    notifications,
    birthdayReminders: data.birthdayReminders ?? [],
    unreadCount: data.unreadCount ?? notifications.filter((item) => !item.read).length,
  };
}

export function NotificationsProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const role = user?.role;
  const sheetRow = user?.sheetRow;
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [birthdayReminders, setBirthdayReminders] = useState<NotificationRecord[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [toasts, setToasts] = useState<NotificationToastItem[]>([]);

  const initializedRef = useRef(false);
  const refreshInFlightRef = useRef<Promise<void> | null>(null);
  const knownIdsRef = useRef<Set<string>>(new Set());
  const toastTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const dismissToast = useCallback((id: string) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
    const timer = toastTimersRef.current.get(id);
    if (timer) {
      clearTimeout(timer);
      toastTimersRef.current.delete(id);
    }
  }, []);

  const pushToast = useCallback(
    (toast: Omit<NotificationToastItem, "id"> & { id?: string }) => {
      // Request submission is already persisted and announced by the notification
      // feed. Suppress the page's immediate success toast (which often uses a
      // green variant) so employees see only the single normal persisted toast.
      // Persisted notifications always have an id and must continue through.
      const isRequestSubmissionToast =
        /(?:ticket|leave|attendance|correction|cancellation|request).{0,40}(?:submitted|created)|(?:submitted|created).{0,40}(?:ticket|leave|attendance|correction|cancellation|request)/i.test(
          `${toast.title} ${toast.body}`,
        );
      if (!toast.id && isRequestSubmissionToast) return;

      // Also gate page-level/local toasts. Without this check, approval pages can
      // show a second toast directly even when persisted notifications are filtered.
      const policy = getDirectToastPolicy(toast.title, toast.body, role);
      if (!policy.show) return;

      const id = toast.id ?? `toast-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const item: NotificationToastItem = {
        id,
        title: toast.title,
        body: toast.body,
        href: toast.href,
        variant: toast.variant ?? "default",
      };

      setToasts((current) => {
        if (current.some((existing) => existing.id === id)) return current;
        return [item, ...current].slice(0, 4);
      });

      const timer = setTimeout(() => dismissToast(id), TOAST_AUTO_DISMISS_MS);
      toastTimersRef.current.set(id, timer);
    },
    [dismissToast, role],
  );

  const applyFetchedNotifications = useCallback(
    (
      items: NotificationRecord[],
      birthdays: NotificationRecord[],
      options?: { announceNew?: boolean },
    ) => {
      setNotifications(items);
      setBirthdayReminders(birthdays);
      setUnreadCount(items.filter((item) => !item.read).length);

      if (!options?.announceNew) return;

      const unseenUnread: NotificationRecord[] = [];
      for (const item of items) {
        if (knownIdsRef.current.has(item.id)) continue;
        knownIdsRef.current.add(item.id);
        if (!item.read) unseenUnread.push(item);
      }

      // If multiple lifecycle events for the same request arrived between polls,
      // show only the newest one (e.g. rejected instead of an older submitted toast).
      for (const item of latestRequestToasts(unseenUnread)) {
        const policy = getNotificationToastPolicy(item.type, role, item.title);
        if (!policy.show) continue;
        pushToast({
          id: item.id,
          title: item.title,
          body: item.body,
          href: item.href || "/notifications",
          variant: policy.variant,
        });
      }
    },
    [pushToast, role],
  );

  const isLoggedIn = Boolean(sheetRow);

  const refresh = useCallback(async () => {
    if (!sheetRow) {
      return;
    }

    if (refreshInFlightRef.current) return refreshInFlightRef.current;

    const run = (async () => {
      try {
        const data = await fetchNotifications();
        const announceNew = initializedRef.current;
        initializedRef.current = true;

        if (!announceNew) {
          // On login, replay unread employee-facing notifications so employees see
          // submissions/decisions that arrived while they were signed out. Admins never
          // receive toasts, including for requests created while they were offline.
          const unreadNotifications = data.notifications.filter((item) => {
            knownIdsRef.current.add(item.id);
            return !item.read;
          });

          // On login, replay only the latest event for each request. Older submission
          // notifications remain in the bell/history but won't create stale toasts.
          for (const item of latestRequestToasts(unreadNotifications)) {
            const policy = getNotificationToastPolicy(item.type, role, item.title);
            if (!policy.show) continue;
            pushToast({
              id: item.id,
              title: item.title,
              body: item.body,
              href: item.href || "/notifications",
              variant: policy.variant,
            });
          }
        }

        applyFetchedNotifications(data.notifications, data.birthdayReminders, { announceNew });
      } catch {
        // Keep previous counts on transient failures.
      } finally {
        setLoading(false);
      }
    })().finally(() => {
      refreshInFlightRef.current = null;
    });

    refreshInFlightRef.current = run;
    return run;
  }, [applyFetchedNotifications, sheetRow, pushToast, role]);

  const markAsRead = useCallback(
    async (id: string): Promise<boolean> => {
      const target = notifications.find((item) => item.id === id);
      if (!target || target.read) return true;

      // Optimistic UI — update instantly, sync in background.
      setNotifications((current) =>
        current.map((item) => (item.id === id ? { ...item, read: true } : item)),
      );
      setUnreadCount((count) => Math.max(0, count - 1));

      try {
        const res = await fetch("/api/notifications", {
          method: "PATCH",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id }),
        });
        if (!res.ok) throw new Error("Failed to mark notification as read");
        return true;
      } catch {
        setNotifications((current) =>
          current.map((item) => (item.id === id ? { ...item, read: false } : item)),
        );
        setUnreadCount((count) => count + 1);
        return false;
      }
    },
    [notifications],
  );

  const markAllAsRead = useCallback(async (): Promise<boolean> => {
    const previous = notifications;
    const unread = previous.filter((item) => !item.read).length;
    if (unread === 0) return true;

    setNotifications((current) => current.map((item) => ({ ...item, read: true })));
    setUnreadCount(0);

    try {
      const res = await fetch("/api/notifications", {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ markAll: true }),
      });
      if (!res.ok) throw new Error("Failed to mark all notifications as read");
      return true;
    } catch {
      setNotifications(previous);
      setUnreadCount(unread);
      return false;
    }
  }, [notifications]);

  useEffect(() => {
    initializedRef.current = false;
    knownIdsRef.current = new Set();
    refreshInFlightRef.current = null;

    if (!sheetRow) {
      return;
    }

    let cancelled = false;

    // Defer setState so it is not synchronous inside the effect body.
    queueMicrotask(() => {
      if (cancelled) return;
      setLoading(true);
      void refresh();
    });

    return () => {
      cancelled = true;
    };
  }, [refresh, sheetRow]);

  useEffect(() => {
    if (!sheetRow) return;

    const onVisible = () => {
      if (document.visibilityState === "visible") {
        void refresh();
      }
    };

    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [refresh, sheetRow]);

  // Poll the shared notification feed so events created by another signed-in user
  // appear without requiring a page refresh or opening the notification bell.
  useEffect(() => {
    if (!sheetRow) return;

    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, NOTIFICATION_POLL_INTERVAL_MS);

    return () => window.clearInterval(interval);
  }, [refresh, sheetRow]);

  useEffect(() => {
    const toastTimers = toastTimersRef.current;
    return () => {
      for (const timer of toastTimers.values()) {
        clearTimeout(timer);
      }
      toastTimers.clear();
    };
  }, []);

  const value = useMemo(
    () => ({
      unreadCount: isLoggedIn ? unreadCount : 0,
      notifications: isLoggedIn ? notifications : [],
      birthdayReminders: isLoggedIn ? birthdayReminders : [],
      loading: isLoggedIn ? loading : false,
      refresh,
      markAsRead,
      markAllAsRead,
      pushToast,
    }),
    [
      isLoggedIn,
      unreadCount,
      notifications,
      birthdayReminders,
      loading,
      refresh,
      markAsRead,
      markAllAsRead,
      pushToast,
    ],
  );

  return (
    <NotificationsContext.Provider value={value}>
      {children}
      <NotificationToastStack items={toasts} onDismiss={dismissToast} />
    </NotificationsContext.Provider>
  );
}

export function useNotifications(): NotificationsContextValue {
  const context = useContext(NotificationsContext);
  if (!context) {
    throw new Error("useNotifications must be used within NotificationsProvider");
  }
  return context;
}

export function useNotificationsOptional(): NotificationsContextValue | null {
  return useContext(NotificationsContext);
}
