import { createHmac, timingSafeEqual } from "node:crypto";
import { Router } from "express";
import { nanoid } from "nanoid";
import { z } from "zod";
import { config } from "../config.js";
import { store } from "../db/store.js";
import { requireAuth, type AuthedRequest } from "../middleware/auth.js";
import { markBookingPaid } from "../services/payments.js";
import { fail, ok } from "../utils/http.js";

export const paymentsRouter = Router();

function razorpayConfigured() {
  return Boolean(config.razorpay.keyId && config.razorpay.keySecret);
}

function safeEqualHex(a: string, b: string) {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) return false;
  return timingSafeEqual(ba, bb);
}

async function createRazorpayOrder(amountPaise: number, receipt: string) {
  const auth = Buffer.from(`${config.razorpay.keyId}:${config.razorpay.keySecret}`).toString(
    "base64",
  );
  const res = await fetch("https://api.razorpay.com/v1/orders", {
    method: "POST",
    headers: {
      Authorization: `Basic ${auth}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      amount: amountPaise,
      currency: "INR",
      receipt,
      payment_capture: 1,
    }),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Razorpay order failed: ${text}`);
  }
  return (await res.json()) as { id: string; amount: number; currency: string };
}

/** Unauthenticated webhook — mount at `/api/payments/webhook` with raw body. */
export const paymentsWebhookRouter = Router();

paymentsWebhookRouter.post("/", async (req, res) => {
  try {
    const secret = config.razorpay.webhookSecret;
    if (!secret) {
      return fail(res, new Error("Webhook secret not configured"), 503);
    }
    const signature = String(req.headers["x-razorpay-signature"] || "");
    const raw =
      (req as typeof req & { rawBody?: Buffer }).rawBody ||
      (Buffer.isBuffer(req.body) ? req.body : null);
    const rawBody = raw ? raw.toString("utf8") : JSON.stringify(req.body);
    const expected = createHmac("sha256", secret).update(rawBody).digest("hex");
    if (!signature || !safeEqualHex(expected, signature)) {
      return fail(res, new Error("Invalid webhook signature"), 400);
    }

    const event = (
      typeof req.body === "object" && req.body && !Buffer.isBuffer(req.body)
        ? req.body
        : JSON.parse(rawBody)
    ) as {
      event?: string;
      payload?: { payment?: { entity?: Record<string, unknown> } };
    };

    const paymentEntity = event.payload?.payment?.entity;
    if (!paymentEntity || event.event !== "payment.captured") {
      return ok(res, { ignored: true, event: event.event || null });
    }

    const orderId = String(paymentEntity.order_id || "");
    const paymentId = String(paymentEntity.id || "");
    if (!orderId) return ok(res, { ignored: true, reason: "no_order" });

    const payment = await store.findPaymentByOrderId(orderId);
    const booking = payment
      ? await store.findBooking(payment.bookingId)
      : await store.findBookingByRazorpayOrder(orderId);
    if (!booking) return ok(res, { ignored: true, reason: "booking_not_found" });

    const result = await markBookingPaid({
      booking,
      orderId,
      paymentId,
      provider: "razorpay",
      ledgerNote: `${booking.deliverable} — brand payment received (webhook)`,
    });
    return ok(res, { paid: true, alreadyPaid: result.alreadyPaid, bookingId: booking.id });
  } catch (error) {
    return fail(res, error, 500);
  }
});

paymentsRouter.use(requireAuth);

paymentsRouter.get("/status", (_req, res) => {
  return ok(res, {
    provider: razorpayConfigured() ? "razorpay" : "dev",
    configured: razorpayConfigured(),
    keyId: razorpayConfigured() ? config.razorpay.keyId : null,
    webhookConfigured: Boolean(config.razorpay.webhookSecret),
  });
});

paymentsRouter.post("/create-order", async (req: AuthedRequest, res) => {
  try {
    if (req.user!.role !== "brand") return fail(res, new Error("Brands only"), 403);
    const body = z.object({ bookingId: z.string().min(3) }).parse(req.body);
    const booking = await store.findBooking(body.bookingId);
    if (!booking) return fail(res, new Error("Booking not found"), 404);
    if (booking.brandUserId !== req.user!.id) return fail(res, new Error("Not your booking"), 403);
    if (!["accepted", "in_progress", "completed", "on_the_way", "nearby", "arrived"].includes(booking.status)) {
      return fail(res, new Error("Booking is not payable yet"), 400);
    }
    if (booking.paymentStatus === "paid") {
      return fail(res, new Error("Booking already paid"), 400);
    }

    const amountPaise = Math.round(booking.price * 100);
    if (razorpayConfigured()) {
      const order = await createRazorpayOrder(amountPaise, booking.id.slice(0, 40));
      const payment = await store.createPayment({
        id: nanoid(),
        bookingId: booking.id,
        brandUserId: req.user!.id,
        amountPaise,
        currency: "INR",
        status: "created",
        provider: "razorpay",
        orderId: order.id,
        createdAt: new Date().toISOString(),
      });
      await store.updateBooking(booking.id, {
        paymentStatus: "pending",
        razorpayOrderId: order.id,
      });
      return ok(res, {
        mode: "razorpay",
        keyId: config.razorpay.keyId,
        orderId: order.id,
        amount: order.amount,
        currency: order.currency,
        paymentId: payment.id,
        booking,
      });
    }

    const payment = await store.createPayment({
      id: nanoid(),
      bookingId: booking.id,
      brandUserId: req.user!.id,
      amountPaise,
      currency: "INR",
      status: "created",
      provider: "dev",
      orderId: `dev_${nanoid(8)}`,
      createdAt: new Date().toISOString(),
    });
    await store.updateBooking(booking.id, { paymentStatus: "pending" });
    return ok(res, {
      mode: "dev",
      message: "Razorpay keys not configured — use /payments/dev-settle to complete in development",
      amount: amountPaise,
      currency: "INR",
      paymentId: payment.id,
      booking,
    });
  } catch (error) {
    return fail(res, error);
  }
});

paymentsRouter.post("/verify", async (req: AuthedRequest, res) => {
  try {
    if (req.user!.role !== "brand") return fail(res, new Error("Brands only"), 403);
    const body = z
      .object({
        bookingId: z.string().min(3),
        razorpay_order_id: z.string().min(3),
        razorpay_payment_id: z.string().min(3),
        razorpay_signature: z.string().min(3),
      })
      .parse(req.body);

    if (!razorpayConfigured()) {
      return fail(res, new Error("Razorpay is not configured"), 400);
    }

    const expected = createHmac("sha256", config.razorpay.keySecret)
      .update(`${body.razorpay_order_id}|${body.razorpay_payment_id}`)
      .digest("hex");
    if (!safeEqualHex(expected, body.razorpay_signature)) {
      return fail(res, new Error("Invalid payment signature"), 400);
    }

    const booking = await store.findBooking(body.bookingId);
    if (!booking || booking.brandUserId !== req.user!.id) {
      return fail(res, new Error("Booking not found"), 404);
    }
    if (booking.razorpayOrderId && booking.razorpayOrderId !== body.razorpay_order_id) {
      return fail(res, new Error("Order does not match booking"), 400);
    }

    const result = await markBookingPaid({
      booking,
      orderId: body.razorpay_order_id,
      paymentId: body.razorpay_payment_id,
      provider: "razorpay",
    });

    return ok(res, { booking: result.booking, paid: true, alreadyPaid: result.alreadyPaid });
  } catch (error) {
    return fail(res, error);
  }
});

paymentsRouter.post("/dev-settle", async (req: AuthedRequest, res) => {
  try {
    if (!config.isDev) {
      return fail(res, new Error("Development settlement is disabled outside development"), 403);
    }
    if (req.user!.role !== "brand") return fail(res, new Error("Brands only"), 403);
    if (razorpayConfigured()) {
      return fail(res, new Error("Razorpay is configured — use /payments/verify"), 400);
    }
    const body = z.object({ bookingId: z.string().min(3) }).parse(req.body);
    const booking = await store.findBooking(body.bookingId);
    if (!booking || booking.brandUserId !== req.user!.id) {
      return fail(res, new Error("Booking not found"), 404);
    }

    const result = await markBookingPaid({
      booking,
      paymentId: `devpay_${nanoid(6)}`,
      provider: "dev",
      ledgerNote: `${booking.deliverable} — DEV settlement (not a real payment)`,
    });

    let updated = result.booking;
    if (booking.status === "in_progress") {
      updated =
        (await store.updateBooking(booking.id, {
          status: "completed",
          completedAt: new Date().toISOString(),
        })) || updated;
    }

    return ok(res, {
      booking: updated,
      paid: true,
      mode: "dev",
      alreadyPaid: result.alreadyPaid,
      note: "DEV ONLY — not a real payment. Configure RAZORPAY_KEY_ID/SECRET for live checkout.",
    });
  } catch (error) {
    return fail(res, error);
  }
});
