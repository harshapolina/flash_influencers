import { Router } from "express";
import { z } from "zod";
import { store } from "../db/store.js";
import { requireAuth, type AuthedRequest } from "../middleware/auth.js";
import { vapidKeys } from "../services/notify.js";
import { fail, ok } from "../utils/http.js";

export const notificationsRouter = Router();

notificationsRouter.use(requireAuth);

notificationsRouter.get("/", async (req: AuthedRequest, res) => {
  try {
    const notifications = await store.listNotifications(req.user!.id);
    return ok(res, { notifications, unread: notifications.filter((n) => !n.readAt).length });
  } catch (error) {
    return fail(res, error);
  }
});

notificationsRouter.post("/read", async (req: AuthedRequest, res) => {
  try {
    const body = z.object({ ids: z.array(z.string()).max(200).optional() }).parse(req.body ?? {});
    await store.markNotificationsRead(req.user!.id, body.ids);
    return ok(res, { ok: true });
  } catch (error) {
    return fail(res, error);
  }
});

/** Public key the browser needs to subscribe to Web Push. */
notificationsRouter.get("/push-key", async (_req: AuthedRequest, res) => {
  try {
    const { publicKey } = await vapidKeys();
    return ok(res, { publicKey });
  } catch (error) {
    return fail(res, error);
  }
});

notificationsRouter.post("/subscribe", async (req: AuthedRequest, res) => {
  try {
    const body = z
      .object({
        endpoint: z.string().url().max(2000),
        keys: z.object({ p256dh: z.string().min(10).max(400), auth: z.string().min(4).max(200) }),
      })
      .parse(req.body);
    await store.savePushSubscription({
      userId: req.user!.id,
      endpoint: body.endpoint,
      p256dh: body.keys.p256dh,
      auth: body.keys.auth,
      createdAt: new Date().toISOString(),
    });
    return ok(res, { ok: true }, 201);
  } catch (error) {
    return fail(res, error);
  }
});

notificationsRouter.post("/unsubscribe", async (req: AuthedRequest, res) => {
  try {
    const body = z.object({ endpoint: z.string().url().max(2000) }).parse(req.body);
    await store.deletePushSubscription(body.endpoint);
    return ok(res, { ok: true });
  } catch (error) {
    return fail(res, error);
  }
});
