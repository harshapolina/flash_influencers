import { Router, type Response } from "express";
import { nanoid } from "nanoid";
import { z } from "zod";
import { store } from "../db/store.js";
import type { Booking, Role, WorkItem } from "../db/types.js";
import {
  formatBookingLabel,
  parseBookingDate,
  toIsoDate,
  validateAgainstAvailability,
} from "../services/availability.js";
import * as escrow from "../services/escrow.js";
import { DELIVERABLE_TYPES, cleanDeliverables, defaultTerms, deliverableSummary, priceMultiplier } from "../services/deliverables.js";
import { requireAuth, type AuthedRequest } from "../middleware/auth.js";
import { ensurePairThread } from "../services/threads.js";
import { duesFor } from "../services/wallet.js";
import { broadcastThreadMessage } from "../ws/chatHub.js";
import { fail, ok } from "../utils/http.js";
import { drivingRoute, travelTimesTo } from "../services/routing.js";
import { loadCreatorUsers, withLiveSocial } from "../services/matching.js";
import { notifyUser } from "../services/notify.js";
import { can, requireCapability } from "../services/accessPolicy.js";
import { brandEligible, creatorEligible } from "../services/eligibility.js";
import { UserModel, lean } from "../db/models.js";
import type { User } from "../db/types.js";

export const bookingsRouter = Router();

bookingsRouter.use(requireAuth);

/** The other side's account must still allow progressing an existing booking. */
async function partyCan(userId: string | undefined) {
  if (!userId) return true; // seed catalog creator without an account (dev only)
  const user = lean<User | null>(await UserModel.findOne({ id: userId }).lean());
  return Boolean(user && can(user, "bookings.progress"));
}

async function counterpartOnHold(b: Booking, role: Role) {
  const otherId = role === "brand" ? b.creatorUserId || (await store.findCreator(b.creatorId))?.userId : b.brandUserId;
  if (await partyCan(otherId)) return null;
  return `This booking is on hold because the ${role === "brand" ? "creator" : "brand"}'s account is restricted.`;
}

/** An account-status refusal, sent with its own HTTP status through sendError. */
function refusal(message: string, status: number) {
  const error = new escrow.EscrowError(message);
  error.status = status;
  return error;
}

/**
 * What one side sees: only its own shoot code, the money breakdown, and — for a creator who hasn't
 * accepted yet — just the area, not the brand's street or pin.
 */
function present(b: Booking, role: Role) {
  const { startOtpHash: _hash, startOtpExpiresAt: _exp, otpAttempts: _attempts, handshake, ...rest } = b;
  delete (rest as { _id?: unknown })._id;
  const locationHidden = role === "creator" && !b.acceptedAt;
  return {
    ...rest,
    ...(locationHidden ? { location: b.locationArea || escrow.areaOf(b.location), geo: undefined, locationHidden } : {}),
    handshake: handshake ? escrow.viewHandshake(handshake, role) : undefined,
    money: escrow.moneyOf(b),
  };
}

function sendError(res: Response, error: unknown) {
  if (error instanceof escrow.EscrowError) {
    return res.status(error.status).json({ error: error.message, distanceM: error.distanceM });
  }
  return fail(res, error);
}

async function bookingsForUser(userId: string, role: Role) {
  if (role === "brand") return store.listBookings({ brandUserId: userId });
  const linked = await store.findCreatorByUserId(userId);
  if (!linked) return [] as Booking[];
  return store.listBookings({ creatorId: linked.id });
}

/** Saves `next` over `prev` (keys that became undefined are removed) and returns the stored booking. */
async function save(prev: Booking, next: Booking) {
  const patch: Record<string, unknown> = {};
  for (const key of new Set([...Object.keys(prev), ...Object.keys(next)])) {
    if (key === "id" || key === "_id") continue;
    const before = (prev as Record<string, unknown>)[key];
    const after = (next as Record<string, unknown>)[key];
    if (JSON.stringify(before) !== JSON.stringify(after)) patch[key] = after;
  }
  if (!Object.keys(patch).length) return next;
  return (await store.updateBooking(prev.id, patch as Partial<Booking>)) || next;
}

/** Runs 24h expiry / 72h auto-approve, persisting and notifying when something changed. */
async function withTimeRules(b: Booking) {
  let next = escrow.applyTimeRules(b, Date.now());
  if (next === b) return b;
  if (next.status === "expired" && b.groupId) {
    // A group request: hand the token to a member that is still open instead of refunding it.
    const handed = await handOffToken(b);
    if (handed !== b) next = escrow.applyTimeRules(handed, Date.now());
  }
  const saved = await save(b, next);
  if (saved.status === "expired" && b.status === "accepted") {
    await announce(saved, {
      brand: `The booking with ${saved.creatorName || "the creator"} lapsed — the details weren't confirmed and paid in time. Nothing was charged.`,
      creator: `${saved.brandName || "The brand"}'s booking lapsed before it was confirmed.`,
      work: { status: "Lapsed", progress: 100, bucket: "completed", needsAccept: false },
    });
  } else if (saved.status === "expired") {
    await announce(saved, {
      brand: `${saved.creatorName || "The creator"} didn't respond in time — your ${escrow.formatInr(escrow.moneyOf(saved).refunded)} token is refunded.`,
      creator: `${saved.brandName || "The brand"}'s request expired.`,
      work: { status: "Expired", progress: 100, bucket: "completed", needsAccept: false },
    });
  }
  if (saved.status === "completed") await onCompleted(saved, "auto");
  if (saved.shotAt && !b.shotAt) await onShootConfirmed(saved, "auto");
  if (saved.dueReminderSentAt && !b.dueReminderSentAt) {
    void notifyUser(saved.creatorUserId, {
      kind: "booking_update",
      title: "Content due soon",
      body: `${saved.brandName || "The brand"}'s ${saved.deliverable} is due ${formatDue(saved.contentDueAt)}. Send it from the booking.`,
      bookingId: saved.id,
      threadId: saved.threadId,
    });
  }
  return saved;
}

/** "Tue, 6 pm" in India time. */
function formatDue(iso?: string) {
  if (!iso) return "soon";
  return new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", weekday: "short", hour: "numeric", minute: "2-digit" });
}

/** Shoot confirmed (by the brand, or by itself after 2h): tell both sides what's held, released and due. */
async function onShootConfirmed(b: Booking, how: "brand" | "auto") {
  const m = escrow.moneyOf(b);
  const creator = (b.creatorName || "The creator").split(" ")[0];
  const ask = CONTENT_ASK[b.contentPlan || "creator"];
  await announce(b, {
    brand: `${how === "auto" ? "Shoot confirmed automatically. " : "Shoot confirmed. "}${escrow.formatInr(m.shootPayment)} is held — ${creator} will ${ask.brand} by ${formatDue(b.contentDueAt)}.`,
    creator: `Shoot confirmed. ${escrow.formatInr(m.tokenRelease)} released to you — ${ask.creator} by ${formatDue(b.contentDueAt)} to get the rest.`,
    work: { status: "Shoot done · content next", progress: 75, bucket: "active" },
  });
  await postToChat(b, b.creatorUserId || b.brandUserId, "deal", `Shoot done · ${escrow.formatInr(m.tokenRelease)} released to the creator`);
  void notifyUser(b.creatorUserId, {
    kind: "booking_update",
    title: "Shoot confirmed",
    body: `${escrow.formatInr(m.tokenRelease)} released. Content due ${formatDue(b.contentDueAt)}.`,
    bookingId: b.id,
    threadId: b.threadId,
  });
}

/** Background sweep: auto-confirms shoots, sends due reminders and auto-approves content even when nobody opens the app. */
export async function sweepBookingTimers() {
  const live = await store.listBookingsByStatus(["in_progress", "delivered", "pending"]);
  for (const b of live) await withTimeRules(b);
}

type Access = { booking: Booking; role: Role };

/** Loads a booking the caller is part of (the brand that made it or the linked creator). */
async function access(req: AuthedRequest, id: string): Promise<Access | { error: string; status: number }> {
  const found = await store.findBooking(id);
  if (!found) return { error: "Booking not found", status: 404 };
  const role = req.user!.role;
  if (role === "brand") {
    if (found.brandUserId !== req.user!.id) return { error: "Not your booking", status: 403 };
  } else {
    const linked = await store.findCreatorByUserId(req.user!.id);
    if (!linked || linked.id !== found.creatorId) return { error: "Not your booking", status: 403 };
  }
  return { booking: await withTimeRules(found), role };
}

async function completedTogether(brandUserId: string, creatorId: number) {
  const all = await store.listBookings({ brandUserId });
  return all.filter((b) => b.creatorId === creatorId && b.status === "completed").length;
}

/** Updates both inbox previews and the creator's work card so every screen reflects the new state. */
async function announce(
  b: Booking,
  text: { brand: string; creator: string; work?: Partial<WorkItem> },
  unreadFor: Role | "both" = "both",
) {
  if (b.threadId) {
    const brandInbox = await store.findMessageByThread(b.brandUserId, b.threadId);
    if (brandInbox) {
      await store.updateMessage(brandInbox.id, {
        preview: text.brand,
        time: "now",
        unread: unreadFor === "creator" ? brandInbox.unread : (brandInbox.unread || 0) + 1,
        bookingId: b.id,
      });
    }
    if (b.creatorUserId) {
      const creatorInbox = await store.findMessageByThread(b.creatorUserId, b.threadId);
      if (creatorInbox) {
        await store.updateMessage(creatorInbox.id, {
          preview: text.creator,
          time: "now",
          unread: unreadFor === "brand" ? creatorInbox.unread : (creatorInbox.unread || 0) + 1,
          bookingId: b.id,
        });
      }
    }
  }
  if (text.work) {
    const creator = await store.findCreator(b.creatorId);
    const creatorUserId = b.creatorUserId || creator?.userId;
    if (creatorUserId) {
      const item = (await store.listWorkItems(creatorUserId)).find(
        (w) => w.campaignId === b.id || w.bookingId === b.id || w.id === `book-${b.id}`,
      );
      if (item) await store.updateWorkItem(item.id, text.work);
    }
  }
}

async function onCompleted(b: Booking, how: "approved" | "auto" | "shoot" = "approved") {
  const m = escrow.moneyOf(b);
  const creator = await store.findCreator(b.creatorId);
  const creatorUserId = b.creatorUserId || creator?.userId;
  const at = new Date().toISOString();
  const pct = Math.round((b.commissionRate ?? 0) * 100);
  if (creatorUserId) {
    const tx = (amount: string, desc: string, status: string) =>
      store.createTransaction({ id: nanoid(), creatorUserId, name: b.brandName || "Brand", desc, amount, status, createdAt: at, campaignId: b.id });
    if (m.direct > 0) {
      await tx(`+₹${m.direct.toLocaleString("en-IN")}`, `${b.deliverable} · paid to you directly by the brand`, "Received directly");
      const rest = m.paidOut;
      if (rest > 0) await tx(`+₹${rest.toLocaleString("en-IN")}`, `${b.deliverable} · rest of payout from escrow`, "Paid");
      if (m.commissionDue > 0)
        await tx(`−₹${m.commissionDue.toLocaleString("en-IN")}`, `${b.deliverable} · ${pct}% commission due (paid directly)`, "Due");
    } else {
      await tx(`+₹${m.payout.toLocaleString("en-IN")}`, `${b.deliverable} payout · ${pct}% commission`, "Paid");
    }
  }
  const direct = m.direct > 0;
  await announce(b, {
    brand:
      how === "auto"
        ? `72 hours passed — content auto-approved and the final ${escrow.formatInr(m.finalPayment)} charged.`
        : direct
          ? `Content approved. You paid ${escrow.formatInr(m.direct)} directly — booking closed.`
          : `You approved ${b.deliverable}. Final payment made, booking complete.`,
    creator: direct
      ? m.commissionDue > 0
        ? `Content approved. You received ${escrow.formatInr(m.direct)} directly — ${escrow.formatInr(m.commissionDue)} commission is due in Earnings.`
        : `Content approved. You received ${escrow.formatInr(m.direct)} directly + ${escrow.formatInr(m.paidOut)} from escrow.`
      : `Content approved — ${escrow.formatInr(m.payout)} in total released to you for ${b.deliverable}.`,
    work: { status: "Paid", progress: 100, bucket: "completed", needsAccept: false },
  });
  await postToChat(b, b.creatorUserId || b.brandUserId, "deal", direct ? "Content approved · paid directly" : `Content approved · ${escrow.formatInr(m.payout)} paid to the creator`);
  void notifyUser(creatorUserId, {
    kind: "booking_completed",
    title: "Booking completed",
    body: `${b.brandName || "The brand"} closed ${b.deliverable}.`,
    bookingId: b.id,
    threadId: b.threadId,
  });
}

/** Puts a price card or a deal note into the booking's chat so both sides see it in the conversation. */
async function postToChat(
  b: Booking,
  senderUserId: string,
  kind: "offer" | "deal",
  text: string,
  meta: { offerId?: string; amount?: number; by?: Role } = {},
) {
  if (!b.threadId) return;
  const message = await store.createChatMessage({
    id: nanoid(),
    threadId: b.threadId,
    senderUserId,
    text,
    createdAt: new Date().toISOString(),
    kind,
    meta: { bookingId: b.id, ...meta },
  });
  broadcastThreadMessage(
    b.threadId,
    { id: message.id, senderUserId, text, createdAt: message.createdAt, kind, meta: message.meta },
    { peerUserIds: [b.brandUserId, ...(b.creatorUserId ? [b.creatorUserId] : [])] },
  );
}

async function groupSiblings(b: Booking) {
  if (!b.groupId) return [] as Booking[];
  const all = await store.listBookings({ brandUserId: b.brandUserId });
  return all.filter((x) => x.groupId === b.groupId && x.id !== b.id);
}

/** If `b` holds a group request's token, moves it to the next open member. Returns `b` without it. */
async function handOffToken(b: Booking) {
  if (!b.groupId || escrow.heldInEscrow(b) <= 0) return b;
  const next = (await groupSiblings(b)).find((x) => x.status === "pending");
  if (!next) return b;
  const [from, to] = escrow.moveToken(b, next, Date.now());
  await save(next, to);
  return from;
}

/** In a group request, pulls the shared token onto `b` before its deal is agreed. */
async function claimGroupToken(b: Booking) {
  if (!b.groupId || escrow.heldInEscrow(b) > 0) return b;
  const holder = (await groupSiblings(b)).find((x) => escrow.heldInEscrow(x) > 0);
  if (!holder) return b;
  const [from, to] = escrow.moveToken(holder, b, Date.now());
  await save(holder, from);
  return save(b, to);
}

/**
 * After a deal is agreed: in a group request the token moves to this booking and every other
 * open member closes as "filled".
 */
async function afterDeal(saved: Booking) {
  if (!saved.groupId) return saved;
  const now = Date.now();
  let winner = saved;
  for (const other of await groupSiblings(saved)) {
    let current = other;
    if (escrow.heldInEscrow(current) > 0 && escrow.heldInEscrow(winner) <= 0) {
      const [from, to] = escrow.moveToken(current, winner, now);
      winner = await save(winner, to);
      current = from;
    }
    const filled = escrow.fill(current, winner.id);
    if (filled !== other || current !== other) {
      const stored = await save(other, filled);
      if (stored.status === "filled") {
        await announce(stored, {
          brand: `${winner.creatorName || "Another creator"} accepted first — this request is closed.`,
          creator: `${stored.brandName || "The brand"} booked another creator for this request.`,
          work: { status: "Filled by another creator", progress: 100, bucket: "completed", needsAccept: false },
        });
      }
    }
  }
  if (escrow.heldInEscrow(winner) <= 0 && winner.status === "accepted") winner = await save(winner, escrow.trueUpToken(winner, now));
  return winner;
}

/** Creator accepts a booking — the one path every accept button goes through. */
export async function creatorAccept(booking: Booking, creatorUserId: string) {
  const creatorUser = lean<User | null>(await UserModel.findOne({ id: creatorUserId }).lean());
  if (!creatorUser || !can(creatorUser, "bookings.respond")) {
    throw refusal("Your account can't respond to booking requests right now.", 403);
  }
  if (!(await brandEligible(booking.brandUserId))) {
    throw refusal("This brand's account is restricted, so the request can't be accepted.", 409);
  }
  const dues = await duesFor(creatorUserId);
  if (dues > 0) throw new escrow.EscrowError(`Clear your ${escrow.formatInr(dues)} commission due in Earnings before accepting new bookings.`);
  const now = Date.now();
  if (booking.status !== "pending") throw new escrow.EscrowError("Booking already reviewed");
  booking = await claimGroupToken(booking);
  const next = escrow.accept(booking, now);
  const { threadId } = await ensurePairThread({
    brandUserId: booking.brandUserId,
    brandName: booking.brandName || "Brand",
    creatorId: booking.creatorId,
    creatorUserId,
    campaign: booking.deliverable,
    bookingId: booking.id,
  });
  let saved = await save(booking, { ...next, threadId, creatorUserId });
  saved = await afterDeal(saved);
  const workId = `book-${booking.id}`;
  const existing = (await store.listWorkItems(creatorUserId)).find((item) => item.campaignId === booking.id || item.id === workId);
  if (!existing) {
    await store.createWorkItem({
      id: workId,
      creatorUserId,
      brand: booking.brandName || "Brand",
      title: `${booking.deliverable} · ${booking.bookingType === "instant" ? "Instant" : "Scheduled"}`,
      status: "Confirmed",
      progress: 35,
      color: "#d7f28f",
      due: booking.date,
      bucket: "active",
      campaignId: booking.id,
      bookingId: booking.id,
      brandUserId: booking.brandUserId,
      threadId,
    });
  }
  const typeLabel = booking.bookingType === "instant" ? "instant" : "scheduled";
  const price = escrow.formatInr(saved.creatorFee ?? saved.price);
  if (escrow.awaitingConfirm(saved)) {
    const who = (booking.creatorName || "The creator").split(" ")[0];
    await announce(saved, {
      brand: `${who} accepted your ${typeLabel} request at ${price}. Send the final details, then pay the token to confirm.`,
      creator: `You accepted ${booking.brandName || "Brand"}'s ${typeLabel} request. They'll send the final details for you to confirm.`,
      work: { status: "Confirming details", progress: 25, bucket: "active", threadId, needsAccept: false, location: saved.location, pay: escrow.formatInr(escrow.moneyOf(saved).payout) },
    });
    await postToChat(saved, creatorUserId, "deal", `Accepted at ${price} · confirming details`, { amount: saved.creatorFee });
    void notifyUser(booking.brandUserId, {
      kind: "booking_accepted",
      title: "Request accepted · confirm details",
      body: `${who} accepted ${booking.deliverable} at ${price}. Send the final details and pay the token to lock it in.`,
      bookingId: booking.id,
      threadId,
    });
    return saved;
  }
  await announce(saved, {
    brand: `${booking.creatorName || "Creator"} accepted your ${typeLabel} booking at ${price}.`,
    creator: `You accepted ${booking.brandName || "Brand"}'s ${typeLabel} booking. Shoot spot: ${saved.location}.`,
    work: { status: "Confirmed", progress: 35, bucket: "active", threadId, needsAccept: false, location: saved.location, pay: escrow.formatInr(escrow.moneyOf(saved).payout) },
  });
  await postToChat(saved, creatorUserId, "deal", `Deal confirmed at ${price}`, { amount: saved.creatorFee });
  void notifyUser(booking.brandUserId, {
    kind: "booking_accepted",
    title: "Booking accepted",
    body: `${booking.creatorName || "The creator"} accepted ${booking.deliverable} at ${price}. Track their arrival live.`,
    bookingId: booking.id,
    threadId,
  });
  return saved;
}

async function creatorDecline(booking: Booking, creatorUserId: string) {
  const handed = await handOffToken(booking);
  const saved = await save(booking, { ...escrow.decline(handed, Date.now()), creatorUserId });
  const m = escrow.moneyOf(saved);
  const others = (await groupSiblings(saved)).filter((x) => x.status === "pending").length;
  await announce(saved, {
    brand:
      others > 0
        ? `${booking.creatorName || "Creator"} declined. ${others} other creator${others === 1 ? " is" : "s are"} still considering your request.`
        : `${booking.creatorName || "Creator"} declined. Your ${escrow.formatInr(m.refunded)} token is refunded.`,
    creator: `You declined ${booking.brandName || "Brand"}'s booking.`,
    work: { status: "Declined", progress: 100, bucket: "completed", needsAccept: false },
  });
  void notifyUser(booking.brandUserId, {
    kind: "booking_declined",
    title: "Booking declined",
    body: `${booking.creatorName || "The creator"} declined ${booking.deliverable}.`,
    bookingId: booking.id,
    threadId: booking.threadId,
  });
  return saved;
}

bookingsRouter.get("/", async (req: AuthedRequest, res) => {
  try {
    const bookings = await bookingsForUser(req.user!.id, req.user!.role);
    const fresh = await Promise.all(bookings.map(withTimeRules));
    return ok(res, { bookings: fresh.map((b) => present(b, req.user!.role)) });
  } catch (error) {
    return fail(res, error);
  }
});

/** Price preview for the booking sheet (the fee tier depends on bookings already completed together). */
bookingsRouter.get("/quote/:creatorId", async (req: AuthedRequest, res) => {
  try {
    const creatorId = Number(req.params.creatorId);
    const amount = Number(req.query.amount);
    const creator = await store.findCreator(creatorId);
    if (!creator) return fail(res, new Error("Creator not found"), 404);
    const together = req.user!.role === "brand" ? await completedTogether(req.user!.id, creatorId) : 0;
    const rates = escrow.feeTier(together);
    const fee = Number.isFinite(amount) && amount > 0 ? amount : creator.priceValue;
    return ok(res, {
      quote: { ...escrow.quote(fee, rates), ...rates, completedTogether: together, tokenRate: escrow.TOKEN_RATE },
    });
  } catch (error) {
    return fail(res, error);
  }
});

bookingsRouter.get("/:id", async (req: AuthedRequest, res) => {
  try {
    const a = await access(req, req.params.id);
    if ("error" in a) return fail(res, new Error(a.error), a.status);
    return ok(res, { booking: present(a.booking, req.user!.role) });
  } catch (error) {
    return fail(res, error);
  }
});

bookingsRouter.post("/", requireCapability("bookings.create"), async (req: AuthedRequest, res) => {
  try {
    if (req.user!.role !== "brand") return fail(res, new Error("Brands only"), 403);
    const body = z
      .object({
        creatorId: z.number().int().positive(),
        /** Extra creators to send the same request to — the first to accept gets it. */
        creatorIds: z.array(z.number().int().positive()).max(5).optional().default([]),
        /** Optional when `deliverables` is sent: the server names it from the list. */
        deliverable: z.string().max(200).optional().default(""),
        price: z.number().positive().optional(),
        date: z.string().min(2),
        time: z.string().regex(/^\d{2}:\d{2}$/, "Pick a time like 14:30").optional(),
        location: z.string().min(2),
        bookingType: z.enum(["instant", "scheduled"]).default("scheduled"),
        brief: z.string().max(1000).optional(),
        multiplier: z.number().positive().optional().default(1),
        offerAmount: z.number().positive().optional(),
        geo: z.object({ lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180) }).optional(),
        paymentMethod: z.enum(["upi", "card", "netbanking"]).optional(),
        contentPlan: z.enum(["creator", "brand", "raw"]).optional().default("creator"),
        /** How long the brand needs the creator on the shoot. */
        durationMins: z.number().int().min(15).max(720).optional(),
        /** Everything the brand needs, with quantities. Sets the deliverable name and the price. */
        deliverables: z.array(z.object({ type: z.enum(DELIVERABLE_TYPES as [string, ...string[]]), qty: z.number().int().min(1).max(20) })).max(8).optional(),
        paymentType: z.enum(["paid", "barter", "paid_barter"]).optional().default("paid"),
        barterDetails: z.string().max(500).optional(),
        references: z
          .array(
            z.object({
              kind: z.enum(["link", "image", "video"]),
              url: z.string().url().max(500).optional(),
              fileId: z.string().regex(/^[\w-]{8,40}$/).optional(),
              name: z.string().max(120).optional(),
            }),
          )
          .max(10)
          .optional(),
        /** Pay the token after the creator accepts and both sides confirm the details. */
        payAfterConfirm: z.boolean().optional().default(false),
      })
      .parse(req.body);
    const deliverables = body.deliverables?.length ? cleanDeliverables(body.deliverables as NonNullable<Booking["deliverables"]>) : undefined;
    if (deliverables) body.deliverable = deliverableSummary(deliverables);
    if (body.deliverable.trim().length < 2) return fail(res, new Error("Say what you need"), 400);
    const barter = body.paymentType === "barter";
    if (body.paymentType !== "paid" && !body.barterDetails?.trim()) return fail(res, new Error("Say what you're offering in barter"), 400);
    const references = (body.references || []).filter((r) => (r.kind === "link" ? Boolean(r.url) : Boolean(r.fileId)));

    const targets = [...new Set([body.creatorId, ...body.creatorIds])];
    const bookingDate = parseBookingDate(body.date, body.bookingType);
    const dateIso = toIsoDate(bookingDate);
    const dateLabel = formatBookingLabel(bookingDate);
    const now = Date.now();
    const typeLabel = body.bookingType === "instant" ? "Instant" : "Scheduled";
    const offerText = body.offerAmount ? ` · offer ${escrow.formatInr(body.offerAmount)}` : "";
    const groupId = targets.length > 1 ? `GRP-${nanoid(6).toUpperCase()}` : undefined;
    const created: Booking[] = [];
    const skipped: string[] = [];

    for (const creatorId of targets) {
      const isLead = created.length === 0;
      const creator = await store.findCreator(creatorId);
      if (!creator) {
        if (creatorId === body.creatorId) return fail(res, new Error("Creator not found"), 404);
        continue;
      }
      // Eligibility is re-checked at request time: a creator suspended mid-search can't be booked.
      if (!(await creatorEligible(creator))) {
        if (creatorId === body.creatorId) return fail(res, new Error("This creator isn't available for bookings right now."), 409);
        skipped.push(creator.name);
        continue;
      }
      let money;
      try {
        validateAgainstAvailability(body.bookingType, dateIso, creator, await store.listBookings({ creatorId: creator.id }));
        const multiplier = deliverables ? priceMultiplier(deliverables, creator) : body.multiplier || 1;
        money = escrow.newBookingMoney({
          // Barter only: no money changes hands for the work itself.
          listPrice: barter ? 0 : Math.round(creator.priceValue * multiplier),
          minPrice: barter ? null : creator.minPrice ? Math.round(creator.minPrice * multiplier) : null,
          offerAmount: barter ? null : body.offerAmount ?? null,
          payLater: body.payAfterConfirm,
          completedTogether: await completedTogether(req.user!.id, creator.id),
          now,
          bookingType: body.bookingType,
        });
      } catch (error) {
        // The main creator must be bookable; extra creators who aren't are skipped.
        if (creatorId === body.creatorId) return sendError(res, error);
        skipped.push(creator.name);
        continue;
      }
      const { threadId } = await ensurePairThread({
        brandUserId: req.user!.id,
        brandName: req.user!.name,
        brandImage: req.user!.avatarUrl || "",
        creatorId: creator.id,
        campaign: body.deliverable,
        seedPreview: `${typeLabel} booking request for ${body.deliverable}.`,
      });
      const booking: Booking = {
        id: `ORB-${nanoid(5).toUpperCase()}`,
        brandUserId: req.user!.id,
        creatorId: creator.id,
        creatorUserId: creator.userId,
        deliverable: body.deliverable,
        date: dateIso,
        time: body.time,
        location: body.location,
        locationArea: escrow.areaOf(body.location),
        geo: body.geo,
        bookingType: body.bookingType,
        brief: body.brief?.trim() || undefined,
        contentPlan: body.contentPlan,
        durationMins: body.durationMins,
        ...(deliverables ? { deliverables } : {}),
        ...(body.paymentType !== "paid" || body.payAfterConfirm ? { paymentType: body.paymentType } : {}),
        ...(body.barterDetails?.trim() && body.paymentType !== "paid" ? { barterDetails: body.barterDetails.trim() } : {}),
        ...(references.length ? { references } : {}),
        status: "pending",
        brandName: req.user!.name,
        creatorName: creator.name,
        threadId,
        createdAt: new Date(now).toISOString(),
        ...money,
        // One token per request: the first booking holds it, the others carry none until they win.
        payments: isLead ? money.payments : [],
        ...(groupId ? { groupId, groupSize: targets.length } : {}),
      };
      await store.createBooking(booking);
      created.push(booking);
      const m = escrow.moneyOf(booking);
      const when = `${dateLabel}${body.time ? ` · ${body.time}` : ""}`;

      const brandInbox = await store.findMessageByThread(req.user!.id, threadId);
      if (brandInbox) {
        await store.updateMessage(brandInbox.id, {
          preview: body.payAfterConfirm
            ? `${typeLabel} request sent for ${when}${offerText}. You pay after they accept and you both confirm the details.`
            : `${typeLabel} request sent for ${when}${offerText}. Token held safely until the work is done.`,
          campaign: body.deliverable,
          time: "now",
          unread: 0,
          bookingId: booking.id,
          category: "campaigns",
        });
      }
      if (creator.userId) {
        const creatorInbox = await store.findMessageByThread(creator.userId, threadId);
        if (creatorInbox) {
          await store.updateMessage(creatorInbox.id, {
            preview: `${req.user!.name} sent ${/^[aeiou]/i.test(typeLabel) ? "an" : "a"} ${typeLabel.toLowerCase()} request for ${body.deliverable} on ${when}${offerText}.${body.payAfterConfirm ? "" : " Token secured."}`,
            campaign: `${req.user!.name} · ${body.deliverable}`,
            time: "now",
            unread: 1,
            bookingId: booking.id,
            category: "campaigns",
          });
        }
        await store.createWorkItem({
          id: `book-${booking.id}`,
          creatorUserId: creator.userId,
          brand: req.user!.name,
          title: `${body.deliverable} · ${typeLabel}`,
          status: body.offerAmount ? "Offer received" : "Booking request",
          progress: 10,
          color: body.bookingType === "instant" ? "#ffe08a" : "#d7f28f",
          due: dateIso,
          bucket: "applications",
          campaignId: booking.id,
          bookingId: booking.id,
          brandUserId: req.user!.id,
          threadId,
          mode: body.bookingType === "instant" ? "instant" : "schedule",
          needsAccept: true,
          pay: escrow.formatInr(m.payout),
          location: escrow.areaOf(body.location),
          brief: body.brief,
        });
      }
      void notifyUser(creator.userId, {
        kind: "booking_new",
        title: `New ${typeLabel.toLowerCase()} booking`,
        body: `${req.user!.name} booked you for ${body.deliverable} · ${when}. Tap to review.`,
        bookingId: booking.id,
        threadId,
      });
      await postToChat(
        booking,
        req.user!.id,
        "offer",
        `${req.user!.name} requested ${body.deliverable} for ${when}`,
        { amount: booking.creatorFee, by: "brand", offerId: booking.offers?.[0]?.id },
      );
    }

    return ok(
      res,
      {
        booking: present(created[0], req.user!.role),
        bookings: created.map((b) => present(b, req.user!.role)),
        skipped,
      },
      201,
    );
  } catch (error) {
    return sendError(res, error);
  }
});

/** Ensure the booking has a shared thread and both inboxes, then return threadId. */
/**
 * Live tracking for a booking: the creator's latest reported location, where the
 * shoot is, and the driving route + arrival estimate between them.
 * Only the booking's brand or its creator can read this.
 */
bookingsRouter.get("/:id/track", async (req: AuthedRequest, res) => {
  try {
    const booking = await store.findBooking(req.params.id);
    if (!booking) return fail(res, new Error("Booking not found"), 404);
    const creator = await store.findCreator(booking.creatorId);
    const isBrand = booking.brandUserId === req.user!.id;
    const isCreator = Boolean(creator?.userId && creator.userId === req.user!.id);
    if (!isBrand && !isCreator) return fail(res, new Error("Not your booking"), 403);

    const owner = creator?.userId ? (await loadCreatorUsers([creator.userId])).get(creator.userId) : undefined;
    const liveCreator = creator ? withLiveSocial(creator, owner) : null;

    const brand = booking.brandUserId ? await store.findUserById(booking.brandUserId) : null;
    const brandPlace = (brand?.profile as { location?: { lat?: number; lon?: number; label?: string; city?: string } } | undefined)
      ?.location;

    // The creator's live position is shared only while the booking is on (accepted or shooting).
    const live = booking.status === "accepted" || booking.status === "in_progress";
    const from =
      live && typeof creator?.lat === "number" && typeof creator?.lon === "number"
        ? { lat: creator.lat, lon: creator.lon }
        : null;
    const to =
      typeof brandPlace?.lat === "number" && typeof brandPlace?.lon === "number"
        ? { lat: brandPlace.lat, lon: brandPlace.lon }
        : null;
    const route = from && to ? await drivingRoute(from, to) : null;

    return ok(res, {
      booking: {
        id: booking.id,
        status: booking.status,
        deliverable: booking.deliverable,
        price: booking.price,
        date: booking.date,
        time: booking.time,
        bookingType: booking.bookingType,
        createdAt: booking.createdAt,
        startedAt: (booking as { startedAt?: string }).startedAt,
        completedAt: (booking as { completedAt?: string }).completedAt,
        threadId: booking.threadId,
      },
      creator: liveCreator
        ? {
            id: liveCreator.id,
            name: liveCreator.name,
            image: liveCreator.image,
            handle: liveCreator.handle,
            city: liveCreator.city,
          }
        : null,
      creatorLocation: from
        ? {
            ...from,
            updatedAt: creator?.locationUpdatedAt ?? null,
            accuracy: creator?.locationAccuracy ?? null,
            city: creator?.city ?? "",
          }
        : null,
      destination: to
        ? { ...to, label: booking.location || brandPlace?.label || brandPlace?.city || "Shoot location" }
        : null,
      route,
    });
  } catch (error) {
    return fail(res, error);
  }
});

bookingsRouter.post("/:id/open-chat", requireCapability("messages.send"), async (req: AuthedRequest, res) => {
  try {
    const a = await access(req, req.params.id);
    if ("error" in a) return fail(res, new Error(a.error), a.status);
    const { booking, role } = a;
    if (["rejected", "declined", "expired"].includes(booking.status)) {
      return fail(res, new Error("Chat unavailable for this booking"), 400);
    }

    const { threadId } = await ensurePairThread({
      brandUserId: booking.brandUserId,
      brandName: booking.brandName || "Brand",
      creatorId: booking.creatorId,
      creatorUserId: role === "creator" ? req.user!.id : booking.creatorUserId,
      campaign: booking.deliverable,
      bookingId: booking.id,
      seedPreview: `${booking.bookingType === "instant" ? "Instant" : "Scheduled"} booking · ${booking.deliverable}`,
    });

    const updated =
      (await store.updateBooking(booking.id, {
        threadId,
        ...(role === "creator" ? { creatorUserId: req.user!.id } : {}),
      })) || { ...booking, threadId };

    return ok(res, { threadId, booking: present(updated, req.user!.role) });
  } catch (error) {
    return fail(res, error);
  }
});

// ── negotiation ──────────────────────────────────────

bookingsRouter.post("/:id/offer", requireCapability("bookings.progress"), async (req: AuthedRequest, res) => {
  try {
    const body = z.object({ amount: z.number().positive(), note: z.string().max(300).optional().default("") }).parse(req.body);
    const a = await access(req, req.params.id);
    if ("error" in a) return fail(res, new Error(a.error), a.status);
    const saved = await save(a.booking, escrow.makeOffer(a.booking, a.role, body.amount, body.note, Date.now()));
    const offer = saved.offers?.find((o) => o.status === "open");
    const who = a.role === "brand" ? saved.brandName || "Brand" : saved.creatorName || "Creator";
    const amount = escrow.formatInr(body.amount);
    const changing = saved.status === "accepted";
    await postToChat(
      saved,
      req.user!.id,
      "offer",
      `${who} ${changing ? "proposed a new price" : a.role === "brand" ? "offered" : "countered with"} ${amount}${body.note ? ` — ${body.note.trim()}` : ""}`,
      { offerId: offer?.id, amount: Math.round(body.amount), by: a.role },
    );
    await announce(
      saved,
      {
        brand: a.role === "brand" ? `You offered ${amount}.` : `${who} ${changing ? "proposed" : "countered with"} ${amount}.`,
        creator: a.role === "creator" ? `You proposed ${amount}.` : `${who} offered ${amount}.`,
        work: changing ? {} : { status: a.role === "creator" ? "Counter sent" : "Offer received" },
      },
      a.role === "brand" ? "creator" : "brand",
    );
    return ok(res, { booking: present(saved, req.user!.role) });
  } catch (error) {
    return sendError(res, error);
  }
});

bookingsRouter.post("/:id/offer/withdraw", requireCapability("bookings.progress"), async (req: AuthedRequest, res) => {
  try {
    const a = await access(req, req.params.id);
    if ("error" in a) return fail(res, new Error(a.error), a.status);
    const offer = a.booking.offers?.find((o) => o.status === "open");
    const saved = await save(a.booking, escrow.withdrawOffer(a.booking, a.role));
    await postToChat(saved, req.user!.id, "deal", `Offer of ${escrow.formatInr(offer?.amount ?? 0)} withdrawn`, {
      offerId: offer?.id,
      by: a.role,
    });
    return ok(res, { booking: present(saved, req.user!.role) });
  } catch (error) {
    return sendError(res, error);
  }
});

bookingsRouter.post("/:id/offer/decline", requireCapability("bookings.progress"), async (req: AuthedRequest, res) => {
  try {
    const a = await access(req, req.params.id);
    if ("error" in a) return fail(res, new Error(a.error), a.status);
    const offer = a.booking.offers?.find((o) => o.status === "open");
    const saved = await save(a.booking, escrow.declineOffer(a.booking, a.role, Date.now()));
    const amount = escrow.formatInr(offer?.amount ?? 0);
    const left = Math.max(0, escrow.MAX_CREATOR_COUNTERS - escrow.creatorCounters(saved));
    const brandPrice = escrow.formatInr(saved.creatorFee ?? saved.price);
    await postToChat(saved, req.user!.id, "deal", `Price of ${amount} declined`, { offerId: offer?.id, by: a.role });
    await announce(
      saved,
      {
        brand: `You declined ${amount}.`,
        creator: `${saved.brandName || "The brand"} declined ${amount}. You can accept ${brandPrice}${left ? " or suggest another price" : ""}.`,
        work: { status: "Price declined" },
      },
      "creator",
    );
    return ok(res, { booking: present(saved, req.user!.role) });
  } catch (error) {
    return sendError(res, error);
  }
});

bookingsRouter.post("/:id/offer/accept", requireCapability("bookings.progress"), async (req: AuthedRequest, res) => {
  try {
    const a = await access(req, req.params.id);
    if ("error" in a) return fail(res, new Error(a.error), a.status);
    const before = a.booking;
    const held = await counterpartOnHold(before, a.role);
    if (held) return fail(res, new Error(held), 409);
    const wasPending = before.status === "pending";
    if (wasPending && a.role === "creator") {
      // The creator taking the brand's offer is the same as accepting the booking.
      const saved = await creatorAccept(before, req.user!.id);
      return ok(res, { booking: present(saved, req.user!.role) });
    }
    if (wasPending && before.creatorUserId) {
      const dues = await duesFor(before.creatorUserId);
      if (dues > 0) return fail(res, new Error("This creator can't take new bookings right now. Try another creator."), 409);
    }
    const claimed = wasPending ? await claimGroupToken(before) : before;
    const next = escrow.acceptOffer(claimed, a.role, Date.now());
    let saved = await save(claimed, a.role === "creator" ? { ...next, creatorUserId: req.user!.id } : next);
    if (wasPending) saved = await afterDeal(saved);
    const price = escrow.formatInr(saved.creatorFee ?? saved.price);
    const payout = escrow.formatInr(escrow.moneyOf(saved).payout);
    await announce(saved, {
      brand: wasPending ? `Deal agreed at ${price}. Booking confirmed.` : `Price updated to ${price}.`,
      creator: wasPending ? `Deal agreed at ${price}. You're booked.` : `Price updated to ${price} — your payout is now ${payout}.`,
      work: wasPending
        ? { status: "Confirmed", progress: 35, bucket: "active", needsAccept: false, pay: payout, location: saved.location }
        : { pay: payout },
    });
    await postToChat(saved, req.user!.id, "deal", wasPending ? `Deal confirmed at ${price}` : `Price updated to ${price}`, {
      amount: saved.creatorFee,
      by: a.role,
    });
    return ok(res, { booking: present(saved, req.user!.role) });
  } catch (error) {
    return sendError(res, error);
  }
});

// ── trip to the shoot spot ───────────────────────────

/**
 * How far the creator is from the shoot spot, by road, from the GPS fix their phone sends.
 * Gives distance and time only, never the spot's coordinates, so it is safe before they accept.
 * Rounded to 100 m so repeated calls can't pin the spot down.
 */
bookingsRouter.post("/:id/distance", async (req: AuthedRequest, res) => {
  try {
    if (req.user!.role !== "creator") return fail(res, new Error("Creators only"), 403);
    const a = await access(req, req.params.id);
    if ("error" in a) return fail(res, new Error(a.error), a.status);
    const geo = a.booking.geo;
    if (!geo) return ok(res, { distance: null });
    const body = (req.body || {}) as { lat?: unknown; lon?: unknown; accuracy?: unknown };
    let from: { lat: number; lon: number } | null = null;
    let accuracy: number | null = null;
    let source: "gps" | "saved" = "gps";
    const lat = Number(body.lat);
    const lon = Number(body.lon);
    if (Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180) {
      from = { lat, lon };
      accuracy = Number.isFinite(Number(body.accuracy)) ? Math.round(Number(body.accuracy)) : null;
    } else {
      const me = await store.findCreatorByUserId(req.user!.id);
      if (typeof me?.lat === "number" && typeof me?.lon === "number") {
        from = { lat: me.lat, lon: me.lon };
        source = "saved";
      }
    }
    if (!from) return ok(res, { distance: null });
    const R = 6371;
    const toRad = (d: number) => (d * Math.PI) / 180;
    const dLat = toRad(geo.lat - from.lat);
    const dLon = toRad(geo.lon - from.lon);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(from.lat)) * Math.cos(toRad(geo.lat)) * Math.sin(dLon / 2) ** 2;
    const straightKm = 2 * R * Math.asin(Math.sqrt(h));
    const route = await drivingRoute(from, geo).catch(() => null);
    const round = (km: number) => Math.round(km * 10) / 10;
    return ok(res, {
      distance: {
        roadKm: route ? round(route.distanceMeters / 1000) : null,
        etaMin: route ? Math.max(1, Math.round(route.durationSeconds / 60)) : null,
        straightKm: round(straightKm),
        source,
        accuracyM: accuracy,
      },
    });
  } catch (error) {
    return sendError(res, error);
  }
});

/** Road route from the creator's latest trip position to the shoot spot, for drawing on the map. */
bookingsRouter.get("/:id/journey/route", async (req: AuthedRequest, res) => {
  try {
    const a = await access(req, req.params.id);
    if ("error" in a) return fail(res, new Error(a.error), a.status);
    const last = a.booking.journey?.last;
    const geo = a.booking.geo;
    if (!last || !geo || a.booking.journey?.arrivedAt) return ok(res, { coordinates: [] });
    const route = await drivingRoute({ lat: last.lat, lon: last.lon }, geo).catch(() => null);
    return ok(res, { coordinates: route?.coordinates ?? [] });
  } catch (error) {
    return sendError(res, error);
  }
});

bookingsRouter.post("/:id/journey/start", requireCapability("bookings.progress"), async (req: AuthedRequest, res) => {
  try {
    if (req.user!.role !== "creator") return fail(res, new Error("Creators only"), 403);
    const a = await access(req, req.params.id);
    if ("error" in a) return fail(res, new Error(a.error), a.status);
    const first = !a.booking.journey?.startedAt;
    const saved = await save(a.booking, escrow.startJourney(a.booking, Date.now()));
    if (first) {
      await announce(
        saved,
        {
          brand: `${saved.creatorName || "The creator"} is on the way. Track them live in the booking.`,
          creator: "Trip started — the brand can see you on the map.",
          work: { status: "On the way", progress: 45 },
        },
        "brand",
      );
    }
    return ok(res, { booking: present(saved, req.user!.role) });
  } catch (error) {
    return sendError(res, error);
  }
});

bookingsRouter.post("/:id/journey/ping", requireCapability("bookings.progress"), async (req: AuthedRequest, res) => {
  try {
    if (req.user!.role !== "creator") return fail(res, new Error("Creators only"), 403);
    const body = z
      .object({ lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180), accuracy: z.number().min(0).max(100000) })
      .parse(req.body);
    const a = await access(req, req.params.id);
    if ("error" in a) return fail(res, new Error(a.error), a.status);
    const arrivedBefore = Boolean(a.booking.journey?.arrivedAt);
    const next = escrow.pingJourney(a.booking, body, Date.now());
    // Real road time to the shoot pin (cached on a ~110 m grid, so frequent pings stay cheap).
    if (next.journey && next.geo && !next.journey.arrivedAt) {
      const [t] = await travelTimesTo(next.geo, [{ lat: body.lat, lon: body.lon }]);
      next.journey = { ...next.journey, etaMin: t.etaMin, roadM: Math.round(t.roadKm * 1000), etaSource: t.source };
    }
    const saved = await save(a.booking, next);
    if (!arrivedBefore && saved.journey?.arrivedAt) {
      await announce(
        saved,
        {
          brand: `${saved.creatorName || "The creator"} has arrived. Swap start codes to begin.`,
          creator: "You've arrived. Swap start codes with the brand.",
          work: { status: "Arrived", progress: 50 },
        },
        "brand",
      );
    }
    return ok(res, { booking: present(saved, req.user!.role) });
  } catch (error) {
    return sendError(res, error);
  }
});

// ── how the balance is paid ──────────────────────────

bookingsRouter.post("/:id/balance-mode", requireCapability("bookings.progress"), async (req: AuthedRequest, res) => {
  try {
    if (req.user!.role !== "brand") return fail(res, new Error("Brands only"), 403);
    const body = z.object({ mode: z.enum(["app", "direct"]) }).parse(req.body);
    const a = await access(req, req.params.id);
    if ("error" in a) return fail(res, new Error(a.error), a.status);
    const saved = await save(a.booking, escrow.setBalanceMode(a.booking, body.mode));
    if (a.booking.balanceMode !== body.mode) {
      const balance = escrow.formatInr(escrow.moneyOf(saved).finalPayment);
      await postToChat(
        saved,
        req.user!.id,
        "deal",
        body.mode === "direct"
          ? `${saved.brandName || "The brand"} will pay the final ${balance} to ${(saved.creatorName || "the creator").split(" ")[0]} directly`
          : `The final ${balance} will be charged through the app`,
        { by: "brand" },
      );
    }
    return ok(res, { booking: present(saved, req.user!.role) });
  } catch (error) {
    return sendError(res, error);
  }
});

// ── shoot day ────────────────────────────────────────

bookingsRouter.post("/:id/check-in", requireCapability("bookings.progress"), async (req: AuthedRequest, res) => {
  try {
    if (req.user!.role !== "creator") return fail(res, new Error("Creators only"), 403);
    const body = z
      .object({
        lat: z.number().min(-90).max(90),
        lon: z.number().min(-180).max(180),
        accuracy: z.number().min(0).max(100000),
      })
      .parse(req.body);
    const a = await access(req, req.params.id);
    if ("error" in a) return fail(res, new Error(a.error), a.status);
    const saved = await save(a.booking, escrow.checkIn(a.booking, body, Date.now()));
    await announce(
      saved,
      {
        brand: `${saved.creatorName || "The creator"} has arrived at the shoot spot. Generate the start OTP.`,
        creator: "You checked in at the shoot spot. Ask the brand for the start OTP.",
        work: { status: "Checked in", progress: 50 },
      },
      "brand",
    );
    return ok(res, { booking: present(saved, req.user!.role) });
  } catch (error) {
    return sendError(res, error);
  }
});

/** One side types the code the other read out. Both start codes → the shoot starts (older bookings may still finish with end codes). */
// ── confirm the details, then pay (bookings made with payAfterConfirm) ──

const party = z.enum(["brand", "creator"]);
const termsSchema = z.object({
  deliverables: z.array(z.object({ type: z.enum(DELIVERABLE_TYPES as [string, ...string[]]), qty: z.number().int().min(1).max(20) })).min(1).max(8),
  publishOn: z.enum(["brand", "creator", "both", "none"]),
  script: party,
  shooting: party,
  editing: party,
  equipment: party,
  rawFootage: z.boolean(),
  revisions: z.number().int().min(0).max(5),
  deliveryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  publishDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  approvalRequired: z.boolean(),
  usageRights: z.enum(["none", "organic", "ads", "full"]),
  usageMonths: z.number().int().min(0).max(60),
  travel: z.enum(["none", "brand", "creator"]),
  travelAmount: z.number().int().min(0).max(1_000_000).optional(),
  barterDetails: z.string().max(500).optional(),
  notes: z.string().max(1000).optional(),
});

/** Starting terms for the brand's confirmation form, built from the request. */
bookingsRouter.get("/:id/terms/draft", async (req: AuthedRequest, res) => {
  try {
    const a = await access(req, req.params.id);
    if ("error" in a) return fail(res, new Error(a.error), a.status);
    return ok(res, { terms: a.booking.confirm?.terms || defaultTerms(a.booking) });
  } catch (error) {
    return sendError(res, error);
  }
});

bookingsRouter.post("/:id/terms", requireCapability("bookings.progress"), async (req: AuthedRequest, res) => {
  try {
    if (req.user!.role !== "brand") return fail(res, new Error("Brands only"), 403);
    const parsed = termsSchema.parse(req.body);
    const terms = { ...parsed, deliverables: cleanDeliverables(parsed.deliverables as NonNullable<Booking["deliverables"]>) };
    const a = await access(req, req.params.id);
    if ("error" in a) return fail(res, new Error(a.error), a.status);
    const before = a.booking;
    const resend = Boolean(before.confirm?.sentAt);
    const saved = await save(before, escrow.sendTerms(before, terms, Date.now()));
    const brand = saved.brandName || "The brand";
    await announce(saved, {
      brand: `Final details sent to ${(saved.creatorName || "the creator").split(" ")[0]}. You pay the token once they agree.`,
      creator: `${brand} ${resend ? "updated" : "sent"} the final details. Check them and agree to confirm the booking.`,
      work: { status: "Check final details", progress: 28, bucket: "active" },
    }, "creator");
    void notifyUser(saved.creatorUserId, {
      kind: "booking_update",
      title: resend ? "Details updated" : "Final details to confirm",
      body: `${brand} ${resend ? "updated" : "sent"} the details for ${saved.deliverable}. Tap to review and agree.`,
      bookingId: saved.id,
      threadId: saved.threadId,
    });
    return ok(res, { booking: present(saved, "brand") });
  } catch (error) {
    return sendError(res, error);
  }
});

bookingsRouter.post("/:id/terms/agree", requireCapability("bookings.progress"), async (req: AuthedRequest, res) => {
  try {
    if (req.user!.role !== "creator") return fail(res, new Error("Creators only"), 403);
    const body = z.object({ version: z.number().int().min(1) }).parse(req.body);
    const a = await access(req, req.params.id);
    if ("error" in a) return fail(res, new Error(a.error), a.status);
    const saved = await save(a.booking, escrow.agreeTerms(a.booking, body.version, Date.now()));
    const creator = (saved.creatorName || "The creator").split(" ")[0];
    const token = escrow.formatInr(escrow.moneyOf(saved).token);
    await announce(saved, {
      brand: `${creator} agreed to the details. Pay the ${token} token to confirm the booking.`,
      creator: `You agreed to the details. The booking is confirmed once ${saved.brandName || "the brand"} pays the token.`,
      work: { status: "Waiting for payment", progress: 30, bucket: "active" },
    }, "brand");
    void notifyUser(saved.brandUserId, {
      kind: "booking_update",
      title: "Details agreed · pay to confirm",
      body: `${creator} agreed to the details for ${saved.deliverable}. Pay the ${token} token to lock it in.`,
      bookingId: saved.id,
      threadId: saved.threadId,
    });
    return ok(res, { booking: present(saved, "creator") });
  } catch (error) {
    return sendError(res, error);
  }
});

bookingsRouter.post("/:id/terms/changes", requireCapability("bookings.progress"), async (req: AuthedRequest, res) => {
  try {
    if (req.user!.role !== "creator") return fail(res, new Error("Creators only"), 403);
    const body = z.object({ note: z.string().min(2).max(500) }).parse(req.body);
    const a = await access(req, req.params.id);
    if ("error" in a) return fail(res, new Error(a.error), a.status);
    const saved = await save(a.booking, escrow.askTermChanges(a.booking, escrow.maskContactInfo(body.note).text, Date.now()));
    const creator = (saved.creatorName || "The creator").split(" ")[0];
    await announce(saved, {
      brand: `${creator} asked for changes: “${saved.confirm?.changesNote}”`,
      creator: `You asked ${saved.brandName || "the brand"} to change the details.`,
      work: { status: "Changes requested", progress: 26, bucket: "active" },
    }, "brand");
    void notifyUser(saved.brandUserId, {
      kind: "booking_update",
      title: "Changes requested",
      body: `${creator}: ${saved.confirm?.changesNote}`,
      bookingId: saved.id,
      threadId: saved.threadId,
    });
    return ok(res, { booking: present(saved, "creator") });
  } catch (error) {
    return sendError(res, error);
  }
});

/** The brand pays the token once the creator agreed: the booking is confirmed and the start code issued. */
bookingsRouter.post("/:id/pay", requireCapability("bookings.progress"), async (req: AuthedRequest, res) => {
  try {
    if (req.user!.role !== "brand") return fail(res, new Error("Brands only"), 403);
    z.object({ paymentMethod: z.enum(["upi", "card", "netbanking"]).optional() }).parse(req.body || {});
    const a = await access(req, req.params.id);
    if ("error" in a) return fail(res, new Error(a.error), a.status);
    const held = await counterpartOnHold(a.booking, "brand");
    if (held) return fail(res, new Error(held), 409);
    const saved = await save(a.booking, escrow.payToken(a.booking, Date.now()));
    const m = escrow.moneyOf(saved);
    const price = escrow.formatInr(saved.creatorFee ?? saved.price);
    await announce(saved, {
      brand: m.token > 0 ? `Booking confirmed — your ${escrow.formatInr(m.token)} token is held safely.` : "Booking confirmed.",
      creator: `${saved.brandName || "The brand"} confirmed the booking${m.token > 0 ? " and paid the token" : ""}. Shoot spot: ${saved.location}.`,
      work: { status: "Confirmed", progress: 35, bucket: "active", location: saved.location },
    });
    await postToChat(saved, req.user!.id, "deal", `Deal confirmed at ${price}`, { amount: saved.creatorFee });
    void notifyUser(saved.creatorUserId, {
      kind: "booking_update",
      title: "Booking confirmed",
      body: `${saved.brandName || "The brand"} confirmed ${saved.deliverable}. You can start the trip when it's time.`,
      bookingId: saved.id,
      threadId: saved.threadId,
    });
    return ok(res, { booking: present(saved, "brand") });
  } catch (error) {
    return sendError(res, error);
  }
});

bookingsRouter.post("/:id/handshake", requireCapability("bookings.progress"), async (req: AuthedRequest, res) => {
  try {
    const body = z.object({ code: z.string().min(4).max(12) }).parse(req.body);
    const a = await access(req, req.params.id);
    if ("error" in a) return fail(res, new Error(a.error), a.status);
    const before = a.booking;
    const held = await counterpartOnHold(before, a.role);
    if (held) return fail(res, new Error(held), 409);
    const result = escrow.verifyHandshake(before, a.role, body.code, Date.now());
    const saved = await save(before, result.booking);
    if (!result.matched) {
      return fail(
        res,
        new Error(
          result.attemptsLeft > 0
            ? `That code doesn't match · ${result.attemptsLeft} ${result.attemptsLeft === 1 ? "try" : "tries"} left`
            : "Too many wrong codes. Ask the brand for a new code.",
        ),
        400,
      );
    }
    const creator = saved.creatorName || "The creator";
    const brand = saved.brandName || "The brand";
    if (before.status === "accepted" && saved.status === "in_progress") {
      await announce(saved, {
        brand: `${creator} entered your start code — the shoot has started.`,
        creator: `Start code matched — the shoot for ${brand} has started.`,
        work: { status: "Shoot in progress", progress: 60, bucket: "active" },
      });
      void notifyUser(saved.brandUserId, {
        kind: "booking_started",
        title: "Shoot started",
        body: `${creator} started ${saved.deliverable}.`,
        bookingId: saved.id,
        threadId: saved.threadId,
      });
    } else if (saved.shotAt && !before.shotAt) {
      await onShootConfirmed(saved, "brand");
    }
    return ok(res, { booking: present(saved, req.user!.role) });
  } catch (error) {
    return sendError(res, error);
  }
});

/** Creator taps "Shoot done" and says when the content will be ready; the brand confirms next. */
bookingsRouter.post("/:id/shoot-done", requireCapability("bookings.progress"), async (req: AuthedRequest, res) => {
  try {
    if (req.user!.role !== "creator") return fail(res, new Error("Creators only"), 403);
    const body = z.object({ dueAt: z.string().datetime().optional() }).parse(req.body ?? {});
    const a = await access(req, req.params.id);
    if ("error" in a) return fail(res, new Error(a.error), a.status);
    const already = escrow.isWrapped(a.booking);
    const saved = await save(a.booking, escrow.markShootDone(a.booking, Date.now(), body.dueAt ? Date.parse(body.dueAt) : undefined));
    if (!already) {
      const creator = (saved.creatorName || "The creator").split(" ")[0];
      const raw = saved.contentPlan === "raw";
      await announce(
        saved,
        {
          brand: raw
            ? `${creator} finished the shoot. Got the footage? Approve & finish, or read your end code to ${creator} and get it by ${formatDue(saved.contentDueAt)}.`
            : `${creator} finished the shoot — content due ${formatDue(saved.contentDueAt)}. Read your end code to ${creator} to confirm.`,
          creator: `You marked the shoot as done. Ask ${saved.brandName || "the brand"} for the end code (it confirms by itself in 2 hours).`,
          work: { status: "Shoot done · confirming" },
        },
        "brand",
      );
      void notifyUser(saved.brandUserId, {
        kind: "booking_update",
        title: "Shoot done · read your end code",
        body: raw ? `${creator} finished the shoot. Got the footage?` : `${creator} finished the shoot. Read your end code to them · content due ${formatDue(saved.contentDueAt)}.`,
        bookingId: saved.id,
        threadId: saved.threadId,
      });
    }
    return ok(res, { booking: present(saved, req.user!.role) });
  } catch (error) {
    return sendError(res, error);
  }
});

/** Brand confirms the shoot (40% held, token share released) — or, with `finish`, approves raw footage on the spot. */
bookingsRouter.post("/:id/confirm-shoot", requireCapability("bookings.progress"), async (req: AuthedRequest, res) => {
  try {
    if (req.user!.role !== "brand") return fail(res, new Error("Brands only"), 403);
    const body = z.object({ finish: z.boolean().optional() }).parse(req.body ?? {});
    const a = await access(req, req.params.id);
    if ("error" in a) return fail(res, new Error(a.error), a.status);
    const before = a.booking;
    const now = Date.now();
    const saved = await save(before, body.finish ? escrow.finishOnSpot(before, now) : escrow.confirmShoot(before, now));
    if (saved.status === "completed") await onCompleted(saved);
    else if (saved.shotAt && !before.shotAt) await onShootConfirmed(saved, "brand");
    return ok(res, { booking: present(saved, req.user!.role) });
  } catch (error) {
    return sendError(res, error);
  }
});

/** Content is late: the brand gives one more day. */
bookingsRouter.post("/:id/extend-due", requireCapability("bookings.progress"), async (req: AuthedRequest, res) => {
  try {
    if (req.user!.role !== "brand") return fail(res, new Error("Brands only"), 403);
    const a = await access(req, req.params.id);
    if ("error" in a) return fail(res, new Error(a.error), a.status);
    const saved = await save(a.booking, escrow.extendDue(a.booking, Date.now()));
    await announce(
      saved,
      {
        brand: `You gave ${(saved.creatorName || "the creator").split(" ")[0]} until ${formatDue(saved.contentDueAt)}.`,
        creator: `${saved.brandName || "The brand"} gave you more time — content now due ${formatDue(saved.contentDueAt)}.`,
      },
      "creator",
    );
    return ok(res, { booking: present(saved, req.user!.role) });
  } catch (error) {
    return sendError(res, error);
  }
});

/** New code for the caller (when the other side ran out of tries). */
bookingsRouter.post("/:id/handshake/refresh", requireCapability("bookings.progress"), async (req: AuthedRequest, res) => {
  try {
    const a = await access(req, req.params.id);
    if ("error" in a) return fail(res, new Error(a.error), a.status);
    const saved = await save(a.booking, escrow.refreshHandshakeCode(a.booking, a.role, Date.now()));
    return ok(res, { booking: present(saved, req.user!.role) });
  } catch (error) {
    return sendError(res, error);
  }
});

// ── delivery & approval ──────────────────────────────

/** What the creator hands over for each content plan. */
const CONTENT_ASK: Record<NonNullable<Booking["contentPlan"]>, { creator: string; brand: string }> = {
  creator: { creator: "post the reel on your page with the brand as collaborator and share the link", brand: "post it on their page and share the link" },
  brand: { creator: "send the edited video for the brand's page", brand: "send the edited video for your page" },
  raw: { creator: "send the raw footage", brand: "send the raw footage" },
};

bookingsRouter.post("/:id/deliver", requireCapability("bookings.progress"), async (req: AuthedRequest, res) => {
  try {
    if (req.user!.role !== "creator") return fail(res, new Error("Creators only"), 403);
    const body = z.object({ link: z.string().max(500).optional(), note: z.string().max(1000).optional() }).parse(req.body);
    if (body.link?.trim() && !/^https?:\/\/\S+$/i.test(body.link.trim())) {
      return fail(res, new Error("Enter a valid link (https://…)"));
    }
    const a = await access(req, req.params.id);
    if ("error" in a) return fail(res, new Error(a.error), a.status);
    const saved = await save(a.booking, escrow.deliver(a.booking, body, Date.now()));
    await announce(
      saved,
      {
        brand: `${saved.creatorName || "Creator"} delivered ${saved.deliverable}. Review within 72h — it auto-approves after that.`,
        creator: "Content submitted. The rest of your payment releases when the brand approves (or automatically in 72h).",
        work: { status: "Delivered · awaiting approval", progress: 85 },
      },
      "brand",
    );
    return ok(res, { booking: present(saved, req.user!.role) });
  } catch (error) {
    return sendError(res, error);
  }
});

bookingsRouter.post("/:id/revision", requireCapability("bookings.progress"), async (req: AuthedRequest, res) => {
  try {
    if (req.user!.role !== "brand") return fail(res, new Error("Brands only"), 403);
    const body = z.object({ note: z.string().min(1).max(600) }).parse(req.body);
    const a = await access(req, req.params.id);
    if ("error" in a) return fail(res, new Error(a.error), a.status);
    const saved = await save(a.booking, escrow.requestRevision(a.booking, body.note, Date.now()));
    await announce(
      saved,
      {
        brand: "Revision requested.",
        creator: `Revision requested: ${body.note.slice(0, 90)}`,
        work: { status: "Revision requested", progress: 70 },
      },
      "creator",
    );
    return ok(res, { booking: present(saved, req.user!.role) });
  } catch (error) {
    return sendError(res, error);
  }
});

bookingsRouter.post("/:id/approve", requireCapability("bookings.complete"), async (req: AuthedRequest, res) => {
  try {
    if (req.user!.role !== "brand") return fail(res, new Error("Brands only"), 403);
    const a = await access(req, req.params.id);
    if ("error" in a) return fail(res, new Error(a.error), a.status);
    const saved = await save(a.booking, escrow.approve(a.booking, Date.now()));
    await onCompleted(saved);
    return ok(res, { booking: present(saved, req.user!.role) });
  } catch (error) {
    return sendError(res, error);
  }
});

bookingsRouter.post("/:id/rate", async (req: AuthedRequest, res) => {
  try {
    if (req.user!.role !== "brand") return fail(res, new Error("Brands only"), 403);
    const body = z.object({ rating: z.number().int().min(1).max(5) }).parse(req.body);
    const a = await access(req, req.params.id);
    if ("error" in a) return fail(res, new Error(a.error), a.status);
    if (a.booking.status !== "completed") return fail(res, new Error("Rate after the booking completes"));
    const saved = await save(a.booking, { ...a.booking, rating: body.rating });
    return ok(res, { booking: present(saved, req.user!.role) });
  } catch (error) {
    return sendError(res, error);
  }
});

// ── cancellations & issues ───────────────────────────

bookingsRouter.get("/:id/cancel-preview", async (req: AuthedRequest, res) => {
  try {
    const a = await access(req, req.params.id);
    if ("error" in a) return fail(res, new Error(a.error), a.status);
    return ok(res, { outcome: escrow.cancellationOutcome(a.booking, a.role, Date.now()) });
  } catch (error) {
    return sendError(res, error);
  }
});

bookingsRouter.post("/:id/cancel", async (req: AuthedRequest, res) => {
  try {
    const body = z.object({ reason: z.string().max(300).optional().default("") }).parse(req.body);
    const a = await access(req, req.params.id);
    if ("error" in a) return fail(res, new Error(a.error), a.status);
    const saved = await save(a.booking, escrow.cancel(a.booking, a.role, body.reason, Date.now()));
    const m = escrow.moneyOf(saved);
    const by = a.role === "brand" ? saved.brandName || "The brand" : saved.creatorName || "The creator";
    await announce(saved, {
      brand: `${a.role === "brand" ? "You" : by} cancelled. ${escrow.formatInr(m.refunded)} refunded to you.`,
      creator:
        `${a.role === "creator" ? "You" : by} cancelled.` +
        (m.paidOut > 0 ? ` ${escrow.formatInr(m.paidOut)} late-cancellation fee paid to you.` : ""),
      work: { status: "Cancelled", progress: 100, bucket: "completed", needsAccept: false },
    });
    return ok(res, { booking: present(saved, req.user!.role) });
  } catch (error) {
    return sendError(res, error);
  }
});

bookingsRouter.post("/:id/close-request", async (req: AuthedRequest, res) => {
  try {
    const body = z.object({ reason: z.string().max(300).optional().default("") }).parse(req.body);
    const a = await access(req, req.params.id);
    if ("error" in a) return fail(res, new Error(a.error), a.status);
    const saved = await save(a.booking, escrow.requestClose(a.booking, a.role, body.reason, Date.now()));
    const by = a.role === "brand" ? saved.brandName || "The brand" : saved.creatorName || "The creator";
    const why = saved.closeRequest?.reason && saved.closeRequest.reason !== "No reason given" ? ` Reason: ${saved.closeRequest.reason}` : "";
    await announce(
      saved,
      {
        brand: a.role === "brand" ? "You asked to close this booking. Waiting for the creator to agree." : `${by} asked to close this booking.${why}`,
        creator: a.role === "creator" ? "You asked to close this booking. Waiting for the brand to agree." : `${by} asked to close this booking.${why}`,
      },
      a.role === "brand" ? "creator" : "brand",
    );
    return ok(res, { booking: present(saved, req.user!.role) });
  } catch (error) {
    return sendError(res, error);
  }
});

bookingsRouter.post("/:id/close-respond", async (req: AuthedRequest, res) => {
  try {
    const body = z.object({ agree: z.boolean() }).parse(req.body);
    const a = await access(req, req.params.id);
    if ("error" in a) return fail(res, new Error(a.error), a.status);
    const asker = a.booking.closeRequest?.by;
    const saved = await save(a.booking, escrow.respondClose(a.booking, a.role, body.agree, Date.now()));
    const m = escrow.moneyOf(saved);
    if (body.agree) {
      await announce(saved, {
        brand: `Booking closed by agreement. ${escrow.formatInr(m.refunded)} refunded to you.`,
        creator: "Booking closed by agreement.",
        work: { status: "Closed", progress: 100, bucket: "completed", needsAccept: false },
      });
    } else {
      const text = asker === a.role ? "Close request withdrawn. The booking carries on." : "Close request declined. The booking carries on.";
      await announce(saved, { brand: text, creator: text });
    }
    return ok(res, { booking: present(saved, req.user!.role) });
  } catch (error) {
    return sendError(res, error);
  }
});

bookingsRouter.post("/:id/dispute", async (req: AuthedRequest, res) => {
  try {
    const body = z.object({ reason: z.string().min(3).max(800) }).parse(req.body);
    const a = await access(req, req.params.id);
    if ("error" in a) return fail(res, new Error(a.error), a.status);
    const saved = await save(a.booking, escrow.openDispute(a.booking, a.role, body.reason, Date.now()));
    const text = "Issue raised — payment is frozen while Orbitly support reviews it (usually within 24h).";
    await announce(saved, { brand: text, creator: text, work: { status: "Under review" } });
    return ok(res, { booking: present(saved, req.user!.role) });
  } catch (error) {
    return sendError(res, error);
  }
});

/**
 * Orbitly support settles an open issue: refund the brand or release the payment to the creator.
 * Both sides are told; used by the admin console (and the dev-only demo route below).
 */
export async function settleDispute(booking: Booking, outcome: "refund" | "release", note?: string) {
  const saved = await save(booking, escrow.resolveDispute(booking, outcome, Date.now()));
  if (outcome === "release") await onCompleted(saved);
  else
    await announce(saved, {
      brand: `Support refunded ${escrow.formatInr(escrow.moneyOf(saved).refunded)} to you.${note ? ` ${note}` : ""}`,
      creator: `Support reviewed the issue and refunded the brand.${note ? ` ${note}` : ""}`,
      work: { status: "Refunded", progress: 100, bucket: "completed" },
    });
  return saved;
}

/**
 * Demo stand-in for the support team's decision. Either party could settle its own dispute,
 * so it is disabled in production: disputes there are for support staff.
 */
bookingsRouter.post("/:id/resolve", async (req: AuthedRequest, res) => {
  try {
    if (process.env.NODE_ENV === "production") {
      return fail(res, new Error("Disputes are resolved by Orbitly support."), 403);
    }
    const body = z.object({ outcome: z.enum(["refund", "release"]) }).parse(req.body);
    const a = await access(req, req.params.id);
    if ("error" in a) return fail(res, new Error(a.error), a.status);
    const saved = await settleDispute(a.booking, body.outcome);
    return ok(res, { booking: present(saved, req.user!.role) });
  } catch (error) {
    return sendError(res, error);
  }
});

// ── status endpoint kept for existing screens (accept / reject / complete) ──

bookingsRouter.patch("/:id", async (req: AuthedRequest, res) => {
  try {
    const body = z.object({ status: z.enum(["accepted", "rejected", "completed"]) }).parse(req.body);
    const a = await access(req, req.params.id);
    if ("error" in a) return fail(res, new Error(a.error), a.status);
    const { booking, role } = a;
    const now = Date.now();

    if (role === "creator" && body.status === "completed") {
      return fail(res, new Error("Creators can only accept or reject"), 400);
    }
    if (role === "brand" && body.status !== "completed") {
      return fail(res, new Error("Brands can only mark completed"), 400);
    }
    if (role === "creator" && !can(req.user!, "bookings.respond")) {
      return fail(res, new Error("Your account can't respond to booking requests right now."), 403);
    }
    if (role === "brand" && !can(req.user!, "bookings.complete")) {
      return fail(res, new Error("Your account can't complete bookings right now."), 403);
    }

    if (body.status === "completed") {
      const saved = await save(booking, escrow.approve(booking, now));
      await onCompleted(saved);
      return ok(res, { booking: present(saved, req.user!.role) });
    }

    const saved =
      body.status === "accepted" ? await creatorAccept(booking, req.user!.id) : await creatorDecline(booking, req.user!.id);
    return ok(res, { booking: present(saved, req.user!.role) });
  } catch (error) {
    return sendError(res, error);
  }
});
