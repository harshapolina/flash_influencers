import { nanoid } from "nanoid";
import { store } from "../db/store.js";
import type { Booking, PaymentRecord } from "../db/types.js";

/** Idempotently mark a booking paid and update the payment ledger. */
export async function markBookingPaid(opts: {
  booking: Booking;
  orderId?: string;
  paymentId?: string;
  provider: PaymentRecord["provider"];
  ledgerNote?: string;
}): Promise<{ booking: Booking; alreadyPaid: boolean }> {
  if (opts.booking.paymentStatus === "paid") {
    return { booking: opts.booking, alreadyPaid: true };
  }

  const payment = await store.findPaymentByBooking(opts.booking.id);
  if (payment) {
    if (payment.status !== "paid") {
      await store.updatePayment(payment.id, {
        status: "paid",
        paymentId: opts.paymentId || payment.paymentId,
        orderId: opts.orderId || payment.orderId,
        paidAt: new Date().toISOString(),
      });
    }
  } else {
    await store.createPayment({
      id: nanoid(),
      bookingId: opts.booking.id,
      brandUserId: opts.booking.brandUserId,
      amountPaise: Math.round(opts.booking.price * 100),
      currency: "INR",
      status: "paid",
      provider: opts.provider,
      orderId: opts.orderId,
      paymentId: opts.paymentId,
      createdAt: new Date().toISOString(),
      paidAt: new Date().toISOString(),
    });
  }

  const updated = (await store.updateBooking(opts.booking.id, {
    paymentStatus: "paid",
    razorpayOrderId: opts.orderId || opts.booking.razorpayOrderId,
    razorpayPaymentId: opts.paymentId || opts.booking.razorpayPaymentId,
  })) as Booking;

  const creator = await store.findCreator(opts.booking.creatorId);
  if (creator?.userId) {
    const existing = (await store.listTransactions(creator.userId)).find(
      (t) => t.campaignId === opts.booking.id && String(t.desc).includes("brand payment"),
    );
    if (!existing) {
      await store.createTransaction({
        id: nanoid(),
        creatorUserId: creator.userId,
        name: opts.booking.brandName || "Brand",
        desc:
          opts.ledgerNote ||
          `${opts.booking.deliverable} — brand payment received`,
        amount: `+₹${opts.booking.price.toLocaleString("en-IN")}`,
        status: "Pending payout",
        createdAt: new Date().toISOString(),
        campaignId: opts.booking.id,
      });
    }
  }

  return { booking: updated, alreadyPaid: false };
}
