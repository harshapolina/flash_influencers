/**
 * Booking pop-up notifications.
 *
 * Each notification is stored (so the app can list it), delivered instantly to any open
 * app over the WebSocket, and sent as a Web Push so it pops up even when the app or
 * browser tab is closed. Web Push keys come from VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY,
 * or are generated once and kept in the database.
 */
import { nanoid } from "nanoid";
import webpush from "web-push";
import { store } from "../db/store.js";
import type { AppNotification } from "../db/types.js";
import { sendToUser } from "../ws/chatHub.js";
import { NotificationDeliveryModel } from "../admin/models.js";
import { sendMail } from "./mail.js";

type VapidKeys = { publicKey: string; privateKey: string };

let vapid: Promise<VapidKeys> | null = null;

export function vapidKeys(): Promise<VapidKeys> {
  if (vapid) return vapid;
  vapid = (async () => {
    const fromEnv = { publicKey: process.env.VAPID_PUBLIC_KEY || "", privateKey: process.env.VAPID_PRIVATE_KEY || "" };
    let keys: VapidKeys | null = fromEnv.publicKey && fromEnv.privateKey ? fromEnv : null;
    if (!keys) keys = await store.getSetting<VapidKeys>("vapid");
    if (!keys) {
      keys = webpush.generateVAPIDKeys();
      await store.setSetting("vapid", keys);
    }
    webpush.setVapidDetails(process.env.VAPID_SUBJECT || "mailto:notifications@orbitly.app", keys.publicKey, keys.privateKey);
    return keys;
  })().catch((error) => {
    vapid = null;
    throw error;
  });
  return vapid;
}

async function logDelivery(
  notification: AppNotification,
  channel: "in_app" | "push" | "email" | "sms",
  status: "sent" | "failed" | "skipped",
  detail?: string,
  attempts = 1,
) {
  try {
    await NotificationDeliveryModel.create({
      notificationId: notification.id,
      userId: notification.userId,
      channel,
      status,
      detail: detail?.slice(0, 300),
      attempts,
      at: new Date().toISOString(),
    });
  } catch (error) {
    console.warn("delivery log failed", error);
  }
}

async function pushToDevices(notification: AppNotification) {
  const subscriptions = await store.listPushSubscriptions(notification.userId);
  if (!subscriptions.length) {
    await logDelivery(notification, "push", "skipped", "no push subscriptions");
    return;
  }
  await vapidKeys();
  const payload = JSON.stringify({
    id: notification.id,
    title: notification.title,
    body: notification.body,
    bookingId: notification.bookingId,
    threadId: notification.threadId,
    kind: notification.kind,
  });
  await Promise.all(
    subscriptions.map(async (sub) => {
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          payload,
          { TTL: 60 * 60 * 24, urgency: "high" },
        );
        await logDelivery(notification, "push", "sent");
      } catch (error) {
        const status = (error as { statusCode?: number }).statusCode;
        // The browser unsubscribed or the subscription expired: forget it.
        if (status === 404 || status === 410) await store.deletePushSubscription(sub.endpoint);
        else console.warn("Web push failed", status || error);
        await logDelivery(notification, "push", "failed", String(status || error));
        return;
      }
    }),
  );
}

/** Stores a notification for `userId` and delivers it live and as a push. Never throws. */
export async function notifyUser(
  userId: string | undefined,
  input: Pick<AppNotification, "kind" | "title" | "body" | "bookingId" | "threadId" | "dedupeKey">,
  opts: { email?: string } = {},
) {
  if (!userId) return;
  try {
    const notification: AppNotification = {
      id: nanoid(),
      userId,
      createdAt: new Date().toISOString(),
      ...input,
    };
    try {
      await store.createNotification(notification);
    } catch (error) {
      // Same dedupeKey already sent (a retried request): do nothing.
      if ((error as { code?: number }).code === 11000) return;
      throw error;
    }
    const live = sendToUser(userId, { type: "notification", notification });
    await logDelivery(notification, "in_app", "sent", live ? `live to ${live} connection(s)` : "stored");
    await pushToDevices(notification);
    if (opts.email) {
      const mail = await sendMail(opts.email, notification.title, notification.body);
      await logDelivery(notification, "email", mail.delivered ? "sent" : "failed", mail.error, mail.attempts);
    }
    // SMS has no provider configured in this project.
  } catch (error) {
    console.warn("Notification failed", error);
  }
}

/** Account/application status notifications: in-app, push and email; no identity details. */
export function notifyAccount(user: { id: string; email: string }, title: string, body: string, dedupeKey: string) {
  return notifyUser(user.id, { kind: "account_update", title, body, dedupeKey }, { email: user.email });
}
