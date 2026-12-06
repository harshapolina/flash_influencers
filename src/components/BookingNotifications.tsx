import { useCallback, useEffect, useRef, useState } from "react";
import { api, type AppNotification } from "../lib/api";
import { connectUserSocket } from "../lib/chatSocket";
import { announceBookingChanged } from "../lib/bookingEvents";
import { Icon, type IconName } from "../lib/icons";
import {
  alertPermission,
  enableBookingAlerts,
  onNotificationTap,
  refreshBookingAlerts,
  showNativeNotification,
  type AlertPermission,
} from "../lib/notifications";

const POLL_MS = 30_000;
const SHOW_MS = 7_000;
/** Unread notifications newer than this still pop up when the app opens. */
const RECENT_MS = 10 * 60_000;
const PROMPT_DISMISSED_KEY = "orbitly.alertsPromptDismissed";

export type NotificationTarget = { kind?: string; bookingId?: string };

/** Window event the apps listen for to navigate when a notification is tapped. */
export const NOTIFICATION_OPEN_EVENT = "orbitly:notification-open";

const ICONS: Record<AppNotification["kind"], IconName> = {
  booking_new: "calendar",
  booking_accepted: "check",
  booking_declined: "close",
  booking_started: "camera",
  booking_completed: "sparkles",
  booking_update: "clock",
};

function readDismissed() {
  try {
    return window.localStorage.getItem(PROMPT_DISMISSED_KEY) === "1";
  } catch {
    return false;
  }
}

function isNotification(value: unknown): value is AppNotification {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<AppNotification>;
  return typeof candidate.id === "string" && typeof candidate.title === "string";
}

/**
 * Booking pop-ups for the signed-in user: a banner inside the app when it's open, a system
 * notification when it isn't, and a one-time card asking to turn alerts on.
 *
 * `skip` lets a screen keep its own UI for some events (the creator's full-screen
 * instant-booking popup, for example).
 */
export function BookingNotifications({
  onOpen,
  skip,
}: {
  onOpen: (target: NotificationTarget) => void;
  skip?: (notification: AppNotification) => boolean;
}) {
  const [queue, setQueue] = useState<AppNotification[]>([]);
  const [permission, setPermission] = useState<AlertPermission>("unsupported");
  const [promptDismissed, setPromptDismissed] = useState(readDismissed);
  const [enabling, setEnabling] = useState(false);
  const seen = useRef(new Set<string>());
  const onOpenRef = useRef(onOpen);
  onOpenRef.current = onOpen;
  const skipRef = useRef(skip);
  skipRef.current = skip;

  const receive = useCallback((notification: AppNotification) => {
    if (seen.current.has(notification.id)) return;
    seen.current.add(notification.id);
    if (notification.bookingId) announceBookingChanged(notification.bookingId);
    if (document.visibilityState !== "visible") {
      // Android app in the background: raise a system notification. (Browsers get the
      // Web Push from the service worker instead.)
      void showNativeNotification(notification);
      return;
    }
    if (skipRef.current?.(notification)) return;
    setQueue((current) => [...current, notification]);
  }, []);

  // Live delivery, with polling as a fallback when the socket is down.
  useEffect(() => {
    let alive = true;
    const load = async (first: boolean) => {
      try {
        const { notifications } = await api.listNotifications();
        if (!alive) return;
        const fresh = [...notifications].reverse();
        for (const item of fresh) {
          const recent = Date.now() - Date.parse(item.createdAt) < RECENT_MS;
          if (first && (item.readAt || !recent)) seen.current.add(item.id);
          else if (!item.readAt) receive(item);
        }
      } catch {
        /* offline; try again later */
      }
    };
    void load(true);
    const timer = window.setInterval(() => void load(false), POLL_MS);
    const close = connectUserSocket((payload) => {
      if (isNotification(payload)) receive(payload);
    });
    return () => {
      alive = false;
      window.clearInterval(timer);
      close();
    };
  }, [receive]);

  // Permission state, silent re-subscribe, and taps on system notifications.
  useEffect(() => {
    void alertPermission().then(setPermission);
    void refreshBookingAlerts();
    return onNotificationTap((target) => onOpenRef.current(target));
  }, []);

  const current = queue[0];

  const dismiss = useCallback(
    (markRead: boolean) => {
      if (!current) return;
      if (markRead) void api.markNotificationsRead([current.id]).catch(() => {});
      setQueue((items) => items.slice(1));
    },
    [current],
  );

  useEffect(() => {
    if (!current) return;
    // It was on screen, so it counts as seen; don't pop it up again next launch.
    const timer = window.setTimeout(() => dismiss(true), SHOW_MS);
    return () => window.clearTimeout(timer);
  }, [current, dismiss]);

  const turnOn = async () => {
    setEnabling(true);
    try {
      setPermission(await enableBookingAlerts());
    } catch {
      setPermission(await alertPermission());
    } finally {
      setEnabling(false);
    }
  };

  const hidePrompt = () => {
    setPromptDismissed(true);
    try {
      window.localStorage.setItem(PROMPT_DISMISSED_KEY, "1");
    } catch {
      /* storage blocked; hidden for this session only */
    }
  };

  return (
    <>
      {current && (
        <div className="notify-layer" role="status" aria-live="polite" key={current.id}>
          <div className="notify-pop">
            <button
              type="button"
              className="notify-main"
              onClick={() => {
                dismiss(true);
                onOpen({ kind: current.kind, bookingId: current.bookingId });
              }}
            >
              <span className={`notify-icon ${current.kind}`} aria-hidden="true">
                <Icon name={ICONS[current.kind] || "bell"} size={18} />
              </span>
              <span className="notify-text">
                <strong>{current.title}</strong>
                <small>{current.body}</small>
              </span>
            </button>
            <button type="button" className="notify-close" aria-label="Dismiss" onClick={() => dismiss(true)}>
              <Icon name="close" size={14} />
            </button>
          </div>
        </div>
      )}
      {!current && permission === "prompt" && !promptDismissed && (
        <div className="notify-layer">
          <div className="notify-pop prompt">
            <span className="notify-icon" aria-hidden="true">
              <Icon name="bell" size={18} />
            </span>
            <span className="notify-text">
              <strong>Turn on booking alerts</strong>
              <small>Get a pop-up for new bookings and updates, even when the app is closed.</small>
            </span>
            <span className="notify-actions">
              <button type="button" className="notify-later" onClick={hidePrompt}>
                Later
              </button>
              <button type="button" className="notify-on" onClick={() => void turnOn()} disabled={enabling}>
                {enabling ? "…" : "Turn on"}
              </button>
            </span>
          </div>
        </div>
      )}
    </>
  );
}
