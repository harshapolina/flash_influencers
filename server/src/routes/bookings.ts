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
import { requireAuth, type AuthedRequest } from "../middleware/auth.js";
import { ensurePairThread } from "../services/threads.js";
import { fail, ok } from "../utils/http.js";

export const bookingsRouter = Router();

bookingsRouter.use(requireAuth);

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
  const next = escrow.applyTimeRules(b, Date.now());
  if (next === b) return b;
  const saved = await save(b, next);
  if (saved.status === "expired") {
    await announce(saved, {
      brand: `${saved.creatorName || "The creator"} didn't respond in time — your ${escrow.formatInr(escrow.moneyOf(saved).refunded)} token is refunded.`,
      creator: `${saved.brandName || "The brand"}'s request expired.`,
      work: { status: "Expired", progress: 100, bucket: "completed", needsAccept: false },
    });
  }
  if (saved.status === "completed") await onCompleted(saved, "auto");
  return saved;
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
  if (creatorUserId) {
    await store.createTransaction({
      id: nanoid(),
      creatorUserId,
      name: b.brandName || "Brand",
      desc: `${b.deliverable} payout · ${Math.round((b.commissionRate ?? 0) * 100)}% commission`,
      amount: `+₹${m.payout.toLocaleString("en-IN")}`,
      status: "Paid",
      createdAt: new Date().toISOString(),
      campaignId: b.id,
    });
  }
  await announce(b, {
    brand:
      how === "auto"
        ? `72 hours passed — content auto-approved and balance ${escrow.formatInr(m.balance)} charged.`
        : how === "shoot"
          ? `Shoot complete. ${escrow.formatInr(m.balance)} balance charged — booking closed.`
          : `You approved ${b.deliverable}. Balance paid, booking complete.`,
    creator: `${escrow.formatInr(m.payout)} released to you for ${b.deliverable}.`,
    work: { status: "Paid", progress: 100, bucket: "completed", needsAccept: false },
  });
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

bookingsRouter.post("/", async (req: AuthedRequest, res) => {
  try {
    if (req.user!.role !== "brand") return fail(res, new Error("Brands only"), 403);
    const body = z
      .object({
        creatorId: z.number().int().positive(),
        deliverable: z.string().min(2),
        price: z.number().positive().optional(),
        date: z.string().min(2),
        time: z.string().min(1).optional(),
        location: z.string().min(2),
        bookingType: z.enum(["instant", "scheduled"]).default("scheduled"),
        brief: z.string().max(500).optional(),
        multiplier: z.number().positive().optional().default(1),
        offerAmount: z.number().positive().optional(),
        geo: z.object({ lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180) }).optional(),
        paymentMethod: z.enum(["upi", "card", "netbanking"]).optional(),
      })
      .parse(req.body);

    const creator = await store.findCreator(body.creatorId);
    if (!creator) return fail(res, new Error("Creator not found"), 404);
    const existingBookings = await store.listBookings({ creatorId: creator.id });

    const bookingDate = parseBookingDate(body.date, body.bookingType);
    const dateIso = toIsoDate(bookingDate);
    const dateLabel = formatBookingLabel(bookingDate);

    try {
      validateAgainstAvailability(body.bookingType, dateIso, creator, existingBookings);
    } catch (error) {
      return fail(res, error, 400);
    }

    const now = Date.now();
    const listPrice = Math.round(creator.priceValue * (body.multiplier || 1));
    const money = escrow.newBookingMoney({
      listPrice,
      offerAmount: body.offerAmount ?? null,
      completedTogether: await completedTogether(req.user!.id, creator.id),
      now,
      bookingType: body.bookingType,
    });
    const typeLabel = body.bookingType === "instant" ? "Instant" : "Scheduled";
    const offerText = body.offerAmount ? ` · offer ${escrow.formatInr(body.offerAmount)}` : "";
    const { threadId } = await ensurePairThread({
      brandUserId: req.user!.id,
      brandName: req.user!.name,
      brandImage: req.user!.avatarUrl || "",
      creatorId: body.creatorId,
      campaign: body.deliverable,
      seedPreview: `${typeLabel} booking request for ${body.deliverable}.`,
    });

    const booking: Booking = {
      id: `ORB-${nanoid(5).toUpperCase()}`,
      brandUserId: req.user!.id,
      creatorId: body.creatorId,
      creatorUserId: creator.userId,
      deliverable: body.deliverable,
      date: dateIso,
      time: body.time,
      location: body.location,
      locationArea: escrow.areaOf(body.location),
      geo: body.geo,
      bookingType: body.bookingType,
      brief: body.brief?.trim() || undefined,
      status: "pending",
      brandName: req.user!.name,
      creatorName: creator.name,
      threadId,
      createdAt: new Date(now).toISOString(),
      ...money,
    };

    await store.createBooking(booking);
    const m = escrow.moneyOf(booking);

    const brandInbox = await store.findMessageByThread(req.user!.id, threadId);
    if (brandInbox) {
      await store.updateMessage(brandInbox.id, {
        preview: `${typeLabel} request sent${offerText}. ${escrow.formatInr(m.token)} token held safely until the work is done.`,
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
          preview: `${req.user!.name} sent a ${typeLabel.toLowerCase()} request for ${body.deliverable} on ${dateLabel}${body.time ? ` · ${body.time}` : ""}${offerText}. Token secured.`,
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

    return ok(res, { booking: present(booking, req.user!.role) }, 201);
  } catch (error) {
    return sendError(res, error);
  }
});

/** Ensure the booking has a shared thread and both inboxes, then return threadId. */
bookingsRouter.post("/:id/open-chat", async (req: AuthedRequest, res) => {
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

bookingsRouter.post("/:id/offer", async (req: AuthedRequest, res) => {
  try {
    const body = z.object({ amount: z.number().positive(), note: z.string().max(300).optional().default("") }).parse(req.body);
    const a = await access(req, req.params.id);
    if ("error" in a) return fail(res, new Error(a.error), a.status);
    const saved = await save(a.booking, escrow.makeOffer(a.booking, a.role, body.amount, body.note, Date.now()));
    const who = a.role === "brand" ? saved.brandName || "Brand" : saved.creatorName || "Creator";
    const amount = escrow.formatInr(body.amount);
    await announce(
      saved,
      {
        brand: a.role === "brand" ? `You offered ${amount}.` : `${who} countered with ${amount}.`,
        creator: a.role === "creator" ? `You countered with ${amount}.` : `${who} offered ${amount}.`,
        work: { status: a.role === "creator" ? "Counter sent" : "Offer received" },
      },
      a.role === "brand" ? "creator" : "brand",
    );
    return ok(res, { booking: present(saved, req.user!.role) });
  } catch (error) {
    return sendError(res, error);
  }
});

bookingsRouter.post("/:id/offer/accept", async (req: AuthedRequest, res) => {
  try {
    const a = await access(req, req.params.id);
    if ("error" in a) return fail(res, new Error(a.error), a.status);
    const next = escrow.acceptOffer(a.booking, a.role, Date.now());
    const saved = await save(a.booking, a.role === "creator" ? { ...next, creatorUserId: req.user!.id } : next);
    const price = escrow.formatInr(saved.creatorFee ?? saved.price);
    await announce(saved, {
      brand: `Deal agreed at ${price}. Booking confirmed.`,
      creator: `Deal agreed at ${price}. You're booked.`,
      work: {
        status: "Confirmed",
        progress: 35,
        bucket: "active",
        needsAccept: false,
        pay: escrow.formatInr(escrow.moneyOf(saved).payout),
        location: saved.location,
      },
    });
    return ok(res, { booking: present(saved, req.user!.role) });
  } catch (error) {
    return sendError(res, error);
  }
});

// ── shoot day ────────────────────────────────────────

bookingsRouter.post("/:id/check-in", async (req: AuthedRequest, res) => {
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

/** One side types the code the other read out. Both start codes → shoot starts; both end codes → shoot closes and the balance is charged. */
bookingsRouter.post("/:id/handshake", async (req: AuthedRequest, res) => {
  try {
    const body = z.object({ code: z.string().min(4).max(12) }).parse(req.body);
    const a = await access(req, req.params.id);
    if ("error" in a) return fail(res, new Error(a.error), a.status);
    const before = a.booking;
    const result = escrow.verifyHandshake(before, a.role, body.code, Date.now());
    const saved = await save(before, result.booking);
    if (!result.matched) {
      return fail(
        res,
        new Error(
          result.attemptsLeft > 0
            ? `That code doesn't match · ${result.attemptsLeft} ${result.attemptsLeft === 1 ? "try" : "tries"} left`
            : `Too many wrong codes. Ask ${a.role === "brand" ? "the creator" : "the brand"} to refresh their code.`,
        ),
        400,
      );
    }
    const creator = saved.creatorName || "The creator";
    const brand = saved.brandName || "The brand";
    if (before.status === "accepted" && saved.status === "in_progress") {
      await announce(saved, {
        brand: `Both start codes matched — the shoot with ${creator} has started.`,
        creator: `Both start codes matched — the shoot for ${brand} has started.`,
        work: { status: "Shoot in progress", progress: 60, bucket: "active" },
      });
    } else if (saved.status === "completed" && before.status !== "completed") {
      await onCompleted(saved, "shoot");
    } else {
      const phase = saved.handshake?.phase === "end" ? "end" : "start";
      await announce(
        saved,
        {
          brand: a.role === "brand" ? `You entered ${creator}'s ${phase} code.` : `${creator} entered your ${phase} code — now enter theirs.`,
          creator: a.role === "creator" ? `You entered ${brand}'s ${phase} code.` : `${brand} entered your ${phase} code — now enter theirs.`,
        },
        a.role === "brand" ? "creator" : "brand",
      );
    }
    return ok(res, { booking: present(saved, req.user!.role) });
  } catch (error) {
    return sendError(res, error);
  }
});

/** New code for the caller (when the other side ran out of tries). */
bookingsRouter.post("/:id/handshake/refresh", async (req: AuthedRequest, res) => {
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

bookingsRouter.post("/:id/deliver", async (req: AuthedRequest, res) => {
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
        creator: "Content submitted. Payment releases when the brand approves (or automatically in 72h).",
        work: { status: "Delivered · awaiting approval", progress: 85 },
      },
      "brand",
    );
    return ok(res, { booking: present(saved, req.user!.role) });
  } catch (error) {
    return sendError(res, error);
  }
});

bookingsRouter.post("/:id/revision", async (req: AuthedRequest, res) => {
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

bookingsRouter.post("/:id/approve", async (req: AuthedRequest, res) => {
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

/** Demo stand-in for the support team's decision until an admin console exists. */
bookingsRouter.post("/:id/resolve", async (req: AuthedRequest, res) => {
  try {
    const body = z.object({ outcome: z.enum(["refund", "release"]) }).parse(req.body);
    const a = await access(req, req.params.id);
    if ("error" in a) return fail(res, new Error(a.error), a.status);
    const saved = await save(a.booking, escrow.resolveDispute(a.booking, body.outcome, Date.now()));
    if (body.outcome === "release") await onCompleted(saved);
    else
      await announce(saved, {
        brand: `Support refunded ${escrow.formatInr(escrow.moneyOf(saved).refunded)} to you.`,
        creator: "Support reviewed the issue and refunded the brand.",
        work: { status: "Refunded", progress: 100, bucket: "completed" },
      });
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

    if (body.status === "completed") {
      const saved = await save(booking, escrow.approve(booking, now));
      await onCompleted(saved);
      return ok(res, { booking: present(saved, req.user!.role) });
    }

    const next = body.status === "accepted" ? escrow.accept(booking, now) : escrow.decline(booking, now);
    const typeLabel = booking.bookingType === "instant" ? "instant" : "scheduled";
    const { threadId } = await ensurePairThread({
      brandUserId: booking.brandUserId,
      brandName: booking.brandName || "Brand",
      creatorId: booking.creatorId,
      creatorUserId: req.user!.id,
      campaign: booking.deliverable,
      bookingId: booking.id,
    });
    const saved = await save(booking, { ...next, threadId, creatorUserId: req.user!.id });

    if (body.status === "accepted") {
      const workId = `book-${booking.id}`;
      const existing = (await store.listWorkItems(req.user!.id)).find(
        (item) => item.campaignId === booking.id || item.id === workId,
      );
      if (!existing) {
        await store.createWorkItem({
          id: workId,
          creatorUserId: req.user!.id,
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
    }

    const m = escrow.moneyOf(saved);
    await announce(saved, {
      brand:
        body.status === "accepted"
          ? `${booking.creatorName || "Creator"} accepted your ${typeLabel} booking for ${booking.deliverable}.`
          : `${booking.creatorName || "Creator"} declined. Your ${escrow.formatInr(m.refunded)} token is refunded.`,
      creator:
        body.status === "accepted"
          ? `You accepted ${booking.brandName || "Brand"}'s ${typeLabel} booking. Shoot spot: ${saved.location}.`
          : `You declined ${booking.brandName || "Brand"}'s ${typeLabel} booking.`,
      work:
        body.status === "accepted"
          ? { status: "Confirmed", progress: 35, bucket: "active", threadId, needsAccept: false, location: saved.location }
          : { status: "Declined", progress: 100, bucket: "completed", threadId, needsAccept: false },
    });

    return ok(res, { booking: present(saved, req.user!.role) });
  } catch (error) {
    return sendError(res, error);
  }
});
