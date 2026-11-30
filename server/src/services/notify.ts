import { nanoid } from "nanoid";
import { store } from "../db/store.js";
import type { Booking } from "../db/types.js";
import { fcmConfigured, sendFcmPush } from "./fcm.js";

export type NotifyPayload = {
  title: string;
  body: string;
  bookingId?: string;
  threadId?: string;
  kind?: string;
};

/** In-app inbox row + optional FCM push (HTTP v1 preferred, legacy key fallback). */
export async function notifyUser(userId: string, payload: NotifyPayload, opts?: {
  peerCreatorId?: number;
  peerUserId?: string;
  peerName?: string;
  campaign?: string;
}) {
  const message = await store.createMessage({
    id: nanoid(),
    userId,
    peerCreatorId: opts?.peerCreatorId,
    peerUserId: opts?.peerUserId,
    peerName: opts?.peerName,
    preview: payload.body,
    campaign: opts?.campaign || payload.title,
    time: "now",
    unread: 1,
    category: "campaigns",
    bookingId: payload.bookingId,
    threadId: payload.threadId,
  });

  const tokens = await store.listDeviceTokens(userId);
  let pushed = 0;
  let mode: "http-v1" | "legacy" | "in-app" = "in-app";
  if (fcmConfigured() && tokens.length) {
    for (const device of tokens) {
      try {
        const result = await sendFcmPush({
          token: device.token,
          title: payload.title,
          body: payload.body,
          data: {
            source: "orbitly",
            kind: payload.kind || "booking",
            bookingId: payload.bookingId || "",
            threadId: payload.threadId || "",
          },
        });
        if (result.ok) {
          pushed += 1;
          if (result.mode !== "none") mode = result.mode;
        }
      } catch {
        /* keep other devices */
      }
    }
  }

  return { message, pushed, devices: tokens.length, mode };
}

export async function notifyBrandOfBooking(
  booking: Booking,
  title: string,
  body: string,
  kind: string,
) {
  return notifyUser(
    booking.brandUserId,
    {
      title,
      body,
      bookingId: booking.id,
      threadId: booking.threadId,
      kind,
    },
    {
      peerCreatorId: booking.creatorId,
      peerName: booking.creatorName,
      campaign: title,
    },
  );
}
