/**
 * Booking notifications on every platform:
 *
 * - Browser: Web Push through a service worker, so pop-ups arrive with the tab closed.
 * - Android app: system notifications through @capacitor/local-notifications for events
 *   that arrive while the app is in the background.
 * - Open app: an in-app pop-up (see NotificationPopup), fed live over the WebSocket.
 */
import { Capacitor } from "@capacitor/core";
import { LocalNotifications } from "@capacitor/local-notifications";
import { api, type AppNotification } from "./api";

export type AlertPermission = "granted" | "denied" | "prompt" | "unsupported";

const SW_URL = "/notifications-sw.js";
const isNative = () => Capacitor.isNativePlatform();

function webPushSupported() {
  return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

export async function alertPermission(): Promise<AlertPermission> {
  if (isNative()) {
    try {
      const { display } = await LocalNotifications.checkPermissions();
      return display === "granted" ? "granted" : display === "denied" ? "denied" : "prompt";
    } catch {
      return "unsupported";
    }
  }
  if (!webPushSupported()) return "unsupported";
  const state = Notification.permission;
  return state === "default" ? "prompt" : state;
}

function base64UrlToBytes(value: string) {
  const padded = (value + "=".repeat((4 - (value.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

/** Registers this browser for Web Push (permission must already be granted). */
async function subscribeWebPush() {
  const registration = await navigator.serviceWorker.register(SW_URL);
  await navigator.serviceWorker.ready;
  let subscription = await registration.pushManager.getSubscription();
  if (!subscription) {
    const { publicKey } = await api.pushKey();
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: base64UrlToBytes(publicKey),
    });
  }
  await api.subscribePush(subscription.toJSON());
}

/**
 * Asks for permission (call from a tap: browsers require a user gesture) and registers
 * this device. Returns the resulting permission.
 */
export async function enableBookingAlerts(): Promise<AlertPermission> {
  if (isNative()) {
    const { display } = await LocalNotifications.requestPermissions();
    return display === "granted" ? "granted" : "denied";
  }
  if (!webPushSupported()) return "unsupported";
  const result = await Notification.requestPermission();
  if (result !== "granted") return result === "denied" ? "denied" : "prompt";
  await subscribeWebPush();
  return "granted";
}

/** Re-registers silently on start-up when permission was given before. */
export async function refreshBookingAlerts() {
  if (isNative() || !webPushSupported() || Notification.permission !== "granted") return;
  try {
    await subscribeWebPush();
  } catch {
    /* push service unavailable (e.g. private window); in-app pop-ups still work */
  }
}

let nativeId = 1;

/** Shows a system notification on Android when the app isn't in front. */
export async function showNativeNotification(notification: AppNotification) {
  if (!isNative()) return;
  try {
    nativeId = (nativeId % 100_000) + 1;
    await LocalNotifications.schedule({
      notifications: [
        {
          id: nativeId,
          title: notification.title,
          body: notification.body,
          extra: { kind: notification.kind, bookingId: notification.bookingId },
        },
      ],
    });
  } catch {
    /* permission not granted */
  }
}

/** Calls `handler` when the user taps a system notification (web or Android). */
export function onNotificationTap(handler: (target: { kind?: string; bookingId?: string }) => void) {
  const cleanups: (() => void)[] = [];

  // Opened from a closed browser: the service worker put the target in the URL.
  const params = new URLSearchParams(window.location.search);
  if (params.get("notify")) {
    handler({ kind: params.get("notify") || undefined, bookingId: params.get("booking") || undefined });
    params.delete("notify");
    params.delete("booking");
    const query = params.toString();
    window.history.replaceState(null, "", `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`);
  }

  if (!isNative() && "serviceWorker" in navigator) {
    const onMessage = (event: MessageEvent) => {
      if (event.data?.type === "notification-open") handler({ kind: event.data.kind, bookingId: event.data.bookingId });
    };
    navigator.serviceWorker.addEventListener("message", onMessage);
    cleanups.push(() => navigator.serviceWorker.removeEventListener("message", onMessage));
  }

  if (isNative()) {
    const listener = LocalNotifications.addListener("localNotificationActionPerformed", (action) => {
      const extra = (action.notification.extra || {}) as { kind?: string; bookingId?: string };
      handler(extra);
    });
    cleanups.push(() => void listener.then((l) => l.remove()));
  }

  return () => cleanups.forEach((cleanup) => cleanup());
}
