import { Router } from "express";
import { nanoid } from "nanoid";
import { z } from "zod";
import { store } from "../db/store.js";
import { requireAuth, type AuthedRequest } from "../middleware/auth.js";
import { fcmConfigured, sendFcmPush } from "../services/fcm.js";
import { fail, ok } from "../utils/http.js";

export const notificationsRouter = Router();
notificationsRouter.use(requireAuth);

notificationsRouter.get("/status", (_req, res) => {
  const configured = fcmConfigured();
  return ok(res, {
    fcmConfigured: configured,
    provider: configured ? "fcm" : "in-app",
    modes: ["http-v1", "legacy"],
  });
});

/** Recent in-app notifications (booking updates, PIN, live tracking) for the signed-in user. */
notificationsRouter.get("/", async (req: AuthedRequest, res) => {
  try {
    const messages = await store.listMessages(req.user!.id);
    const items = messages.slice(0, 40).map((m) => ({
      id: m.id,
      title: m.campaign || "Orbitly",
      body: m.preview,
      time: m.time,
      unread: m.unread > 0,
      bookingId: m.bookingId || null,
      threadId: m.threadId || null,
      peerName: m.peerName || null,
      peerCreatorId: m.peerCreatorId ?? null,
    }));
    return ok(res, {
      notifications: items,
      unreadCount: items.filter((n) => n.unread).length,
      provider: fcmConfigured() ? "fcm" : "in-app",
    });
  } catch (error) {
    return fail(res, error);
  }
});

notificationsRouter.post("/read-all", async (req: AuthedRequest, res) => {
  try {
    const messages = await store.listMessages(req.user!.id);
    let updated = 0;
    for (const m of messages) {
      if (m.unread > 0) {
        await store.updateMessage(m.id, { unread: 0 });
        updated += 1;
      }
    }
    return ok(res, { updated });
  } catch (error) {
    return fail(res, error);
  }
});

notificationsRouter.post("/register", async (req: AuthedRequest, res) => {
  try {
    const body = z
      .object({
        token: z.string().min(8),
        platform: z.enum(["web", "android", "ios"]).default("web"),
      })
      .parse(req.body);
    const record = await store.upsertDeviceToken({
      id: nanoid(),
      userId: req.user!.id,
      token: body.token,
      platform: body.platform,
      updatedAt: new Date().toISOString(),
    });
    return ok(res, { registered: true, device: record });
  } catch (error) {
    return fail(res, error);
  }
});

notificationsRouter.post("/test", async (req: AuthedRequest, res) => {
  try {
    const body = z
      .object({
        title: z.string().default("Orbitly"),
        body: z.string().default("Test notification"),
      })
      .parse(req.body);
    const tokens = await store.listDeviceTokens(req.user!.id);
    if (!tokens.length) {
      return ok(res, {
        sent: 0,
        mode: "in-app",
        message: "No device tokens registered yet",
      });
    }
    if (!fcmConfigured()) {
      return ok(res, {
        sent: 0,
        mode: "in-app",
        queued: tokens.length,
        message:
          "FCM not configured — set FCM_SERVICE_ACCOUNT_JSON/PATH or FCM_SERVER_KEY. Tokens are stored.",
        preview: body,
      });
    }

    let sent = 0;
    let mode: "http-v1" | "legacy" | "none" = "none";
    for (const device of tokens) {
      const result = await sendFcmPush({
        token: device.token,
        title: body.title,
        body: body.body,
        data: { source: "orbitly" },
      });
      if (result.ok) {
        sent += 1;
        mode = result.mode;
      }
    }
    return ok(res, { sent, mode, total: tokens.length });
  } catch (error) {
    return fail(res, error);
  }
});
