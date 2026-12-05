import { Router } from "express";
import { randomInt } from "node:crypto";
import { nanoid } from "nanoid";
import { z } from "zod";
import { config } from "../config.js";
import { store } from "../db/store.js";
import type { Booking } from "../db/types.js";
import {
  formatBookingLabel,
  parseBookingDate,
  toIsoDate,
  validateAgainstAvailability,
} from "../services/availability.js";
import { requireAuth, type AuthedRequest } from "../middleware/auth.js";
import { ensurePairThread } from "../services/threads.js";
import { hashOtp } from "../utils/crypto.js";
import { fail, ok } from "../utils/http.js";
import { drivingRoute } from "../services/routing.js";
import { loadCreatorUsers, withLiveSocial } from "../services/matching.js";
import { notifyUser } from "../services/notify.js";
import { can, requireCapability } from "../services/accessPolicy.js";
import { brandEligible, creatorEligible } from "../services/eligibility.js";
import { UserModel, lean } from "../db/models.js";
import type { User } from "../db/types.js";

const MAX_START_OTP_ATTEMPTS = 5;

/** The counter-party's account must still allow progressing an existing booking. */
async function partyCan(userId: string | undefined, capability: "bookings.progress") {
  if (!userId) return true; // seed catalog creator without an account (dev only)
  const user = lean<User | null>(await UserModel.findOne({ id: userId }).lean());
  return Boolean(user && can(user, capability));
}

export const bookingsRouter = Router();

bookingsRouter.use(requireAuth);

async function bookingsForUser(userId: string, role: "brand" | "creator") {
  if (role === "brand") {
    return store.listBookings({ brandUserId: userId });
  }
  const linked = await store.findCreatorByUserId(userId);
  if (!linked) return [] as Booking[];
  return store.listBookings({ creatorId: linked.id });
}

bookingsRouter.get("/", async (req: AuthedRequest, res) => {
  try {
    const bookings = await bookingsForUser(req.user!.id, req.user!.role);
    return ok(res, { bookings });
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
        deliverable: z.string().min(2),
        price: z.number().positive().optional(),
        date: z.string().min(2),
        time: z.string().min(1).optional(),
        location: z.string().min(2),
        bookingType: z.enum(["instant", "scheduled"]).default("scheduled"),
        brief: z.string().max(500).optional(),
        multiplier: z.number().positive().optional().default(1),
      })
      .parse(req.body);

    const creator = await store.findCreator(body.creatorId);
    if (!creator) return fail(res, new Error("Creator not found"), 404);
    // Search eligibility is re-checked at request time: a creator suspended mid-search can't be booked.
    if (!(await creatorEligible(creator))) {
      return fail(res, new Error("This creator isn't available for bookings right now."), 409);
    }
    const existingBookings = await store.listBookings({ creatorId: creator.id });

    const bookingDate = parseBookingDate(body.date, body.bookingType);
    const dateIso = toIsoDate(bookingDate);
    const dateLabel = formatBookingLabel(bookingDate);

    try {
      validateAgainstAvailability(body.bookingType, dateIso, creator, existingBookings);
    } catch (error) {
      return fail(res, error, 400);
    }

    const subtotal = Math.round(creator.priceValue * (body.multiplier || 1));
    const fee = Math.round(subtotal * config.platformFeeRate);
    const total = body.price ?? subtotal + fee;
    const typeLabel = body.bookingType === "instant" ? "Instant" : "Scheduled";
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
      price: total,
      date: dateIso,
      time: body.time,
      location: body.location,
      bookingType: body.bookingType,
      brief: body.brief?.trim() || undefined,
      status: "pending",
      brandName: req.user!.name,
      creatorName: creator.name,
      threadId,
      createdAt: new Date().toISOString(),
    };

    await store.createBooking(booking);

    const brandInbox = await store.findMessageByThread(req.user!.id, threadId);
    if (brandInbox) {
      await store.updateMessage(brandInbox.id, {
        preview: `${typeLabel} booking request sent for ${body.deliverable}.`,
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
          preview: `${req.user!.name} sent a ${typeLabel.toLowerCase()} request for ${body.deliverable} on ${dateLabel}${body.time ? ` · ${body.time}` : ""}.`,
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
        status: "Booking request",
        progress: 10,
        color: body.bookingType === "instant" ? "#ffe08a" : "#d7f28f",
        due: dateIso,
        bucket: "applications",
        campaignId: booking.id,
        brandUserId: req.user!.id,
        threadId,
        mode: body.bookingType === "instant" ? "instant" : "schedule",
        needsAccept: true,
      });
    }

    void notifyUser(creator.userId, {
      kind: "booking_new",
      title: `New ${typeLabel.toLowerCase()} booking`,
      body: `${req.user!.name} booked you for ${body.deliverable} · ${dateLabel}${body.time ? `, ${body.time}` : ""}. Tap to review.`,
      bookingId: booking.id,
      threadId,
    });

    return ok(res, { booking }, 201);
  } catch (error) {
    return fail(res, error);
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

    const from =
      typeof creator?.lat === "number" && typeof creator?.lon === "number"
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
    const booking = await store.findBooking(req.params.id);
    if (!booking) return fail(res, new Error("Booking not found"), 404);

    const role = req.user!.role;
    if (role === "brand") {
      if (booking.brandUserId !== req.user!.id) {
        return fail(res, new Error("Not your booking"), 403);
      }
    } else if (role === "creator") {
      const linked = await store.findCreatorByUserId(req.user!.id);
      if (!linked || linked.id !== booking.creatorId) {
        return fail(res, new Error("Not your booking"), 403);
      }
    } else {
      return fail(res, new Error("Unauthorized"), 403);
    }

    if (!["pending", "accepted", "in_progress", "completed"].includes(booking.status)) {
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

    return ok(res, { threadId, booking: updated });
  } catch (error) {
    return fail(res, error);
  }
});

bookingsRouter.post("/:id/start-otp", requireCapability("bookings.progress"), async (req: AuthedRequest, res) => {
  try {
    if (req.user!.role !== "brand") return fail(res, new Error("Brands only"), 403);
    const booking = await store.findBooking(req.params.id);
    if (!booking) return fail(res, new Error("Booking not found"), 404);
    if (booking.brandUserId !== req.user!.id) return fail(res, new Error("Not your booking"), 403);
    if (booking.status !== "accepted") {
      return fail(res, new Error("Start OTP is only for accepted bookings"), 400);
    }
    const creatorUserId = booking.creatorUserId || (await store.findCreator(booking.creatorId))?.userId;
    if (!(await partyCan(creatorUserId, "bookings.progress"))) {
      return fail(res, new Error("This booking is on hold because the creator's account is restricted."), 409);
    }
    const code = String(randomInt(100000, 999999));
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
    const updated = await store.updateBooking(booking.id, {
      startOtpHash: hashOtp(code),
      startOtpExpiresAt: expiresAt,
      startOtpAttempts: 0,
    });
    if (!updated) return fail(res, new Error("Unable to issue start OTP"), 500);
    await store.createMessage({
      id: nanoid(),
      userId: booking.brandUserId,
      peerCreatorId: booking.creatorId,
      preview: `Start OTP generated for ${booking.deliverable}. Share it with the creator on-site.`,
      campaign: booking.deliverable,
      time: "now",
      unread: 0,
      category: "campaigns",
    });
    return ok(res, { booking: updated, code, expiresAt });
  } catch (error) {
    return fail(res, error);
  }
});

bookingsRouter.post("/:id/verify-start", requireCapability("bookings.progress"), async (req: AuthedRequest, res) => {
  try {
    if (req.user!.role !== "creator") return fail(res, new Error("Creators only"), 403);
    const body = z.object({ code: z.string().min(4).max(8) }).parse(req.body);
    const booking = await store.findBooking(req.params.id);
    if (!booking) return fail(res, new Error("Booking not found"), 404);
    const linked = await store.findCreatorByUserId(req.user!.id);
    if (!linked || linked.id !== booking.creatorId) {
      return fail(res, new Error("Not your booking"), 403);
    }
    if (booking.status !== "accepted") {
      return fail(res, new Error("Booking is not ready to start"), 400);
    }
    if (!booking.startOtpHash || !booking.startOtpExpiresAt) {
      return fail(res, new Error("Brand has not generated a start OTP yet"), 400);
    }
    if (new Date(booking.startOtpExpiresAt).getTime() < Date.now()) {
      return fail(res, new Error("Start OTP expired — ask the brand to generate a new one"), 400);
    }
    if ((booking.startOtpAttempts ?? 0) >= MAX_START_OTP_ATTEMPTS) {
      return fail(res, new Error("Too many wrong codes. Ask the brand to generate a new one."), 429);
    }
    if (!(await partyCan(booking.brandUserId, "bookings.progress"))) {
      return fail(res, new Error("This booking is on hold because the brand's account is restricted."), 409);
    }
    if (hashOtp(body.code.trim()) !== booking.startOtpHash) {
      await store.updateBooking(booking.id, { startOtpAttempts: (booking.startOtpAttempts ?? 0) + 1 });
      return fail(res, new Error("Invalid start OTP"), 400);
    }
    const startedAt = new Date().toISOString();
    const updated = await store.updateBooking(booking.id, {
      status: "in_progress",
      startedAt,
      startOtpHash: undefined,
      startOtpExpiresAt: undefined,
      startOtpAttempts: undefined,
    });
    if (!updated) return fail(res, new Error("Unable to start booking"), 500);
    void notifyUser(booking.brandUserId, {
      kind: "booking_started",
      title: "Shoot started",
      body: `${booking.creatorName || "Your creator"} started ${booking.deliverable}.`,
      bookingId: booking.id,
      threadId: booking.threadId,
    });

    const workId = `book-${booking.id}`;
    const existing = (await store.listWorkItems(req.user!.id)).find(
      (item) => item.campaignId === booking.id || item.id === workId,
    );
    if (existing) {
      await store.updateWorkItem(existing.id, {
        status: "In progress",
        progress: 60,
        bucket: "active",
      });
    }
    await store.createMessage({
      id: nanoid(),
      userId: booking.brandUserId,
      peerCreatorId: booking.creatorId,
      preview: `${booking.creatorName || "Creator"} started the collaboration for ${booking.deliverable}.`,
      campaign: booking.deliverable,
      time: "now",
      unread: 1,
      category: "campaigns",
    });
    return ok(res, { booking: updated });
  } catch (error) {
    return fail(res, error);
  }
});

bookingsRouter.patch("/:id", async (req: AuthedRequest, res) => {
  try {
    const body = z
      .object({
        status: z.enum(["accepted", "rejected", "completed"]),
      })
      .parse(req.body);

    const booking = await store.findBooking(req.params.id);
    if (!booking) return fail(res, new Error("Booking not found"), 404);

    if (req.user!.role === "creator") {
      const linked = await store.findCreatorByUserId(req.user!.id);
      if (!linked || linked.id !== booking.creatorId) {
        return fail(res, new Error("Not your booking"), 403);
      }
      if (!["accepted", "rejected"].includes(body.status)) {
        return fail(res, new Error("Creators can only accept or reject"), 400);
      }
      if (!can(req.user!, "bookings.respond")) {
        return fail(res, new Error("Your account can't respond to booking requests right now."), 403);
      }
      if (body.status === "accepted" && !(await brandEligible(booking.brandUserId))) {
        return fail(res, new Error("This brand's account is restricted, so the request can't be accepted."), 409);
      }
      if (booking.status !== "pending") {
        return fail(res, new Error("Booking already reviewed"), 400);
      }
    } else if (req.user!.role === "brand") {
      if (booking.brandUserId !== req.user!.id) {
        return fail(res, new Error("Not your booking"), 403);
      }
      if (body.status !== "completed") {
        return fail(res, new Error("Brands can only mark completed"), 400);
      }
      if (!can(req.user!, "bookings.complete")) {
        return fail(res, new Error("Your account can't complete bookings right now."), 403);
      }
      if (!["accepted", "in_progress"].includes(booking.status)) {
        return fail(res, new Error("Only accepted or in-progress bookings can be completed"), 400);
      }
    } else {
      return fail(res, new Error("Unauthorized"), 403);
    }

    const patch: Partial<Booking> = { status: body.status };
    if (body.status === "completed") patch.completedAt = new Date().toISOString();
    const updated = await store.updateBooking(booking.id, patch);
    if (!updated) return fail(res, new Error("Unable to update booking"), 500);

    const typeLabel = booking.bookingType === "instant" ? "Instant" : "Scheduled";

    if (body.status === "accepted" || body.status === "rejected") {
      const accepted = body.status === "accepted";
      void notifyUser(booking.brandUserId, {
        kind: accepted ? "booking_accepted" : "booking_declined",
        title: accepted ? "Booking accepted" : "Booking declined",
        body: accepted
          ? `${booking.creatorName || "The creator"} accepted ${booking.deliverable}. Track their arrival live.`
          : `${booking.creatorName || "The creator"} declined ${booking.deliverable}.`,
        bookingId: booking.id,
        threadId: booking.threadId,
      });
    } else if (body.status === "completed") {
      const creatorUserId = booking.creatorUserId || (await store.findCreator(booking.creatorId))?.userId;
      void notifyUser(creatorUserId, {
        kind: "booking_completed",
        title: "Booking completed",
        body: `${booking.brandName || "The brand"} marked ${booking.deliverable} complete. Your payout is on its way.`,
        bookingId: booking.id,
        threadId: booking.threadId,
      });
    }

    let responseBooking = updated;

    if (body.status === "accepted" || body.status === "rejected") {
      const { threadId } = await ensurePairThread({
        brandUserId: booking.brandUserId,
        brandName: booking.brandName || "Brand",
        creatorId: booking.creatorId,
        creatorUserId:
          req.user!.role === "creator" ? req.user!.id : booking.creatorUserId,
        campaign: booking.deliverable,
        bookingId: booking.id,
        seedPreview:
          body.status === "accepted"
            ? `${booking.creatorName || "Creator"} accepted your ${typeLabel.toLowerCase()} booking for ${booking.deliverable}.`
            : `${booking.creatorName || "Creator"} declined your ${typeLabel.toLowerCase()} booking for ${booking.deliverable}.`,
      });

      responseBooking =
        (await store.updateBooking(booking.id, {
          threadId,
          ...(req.user!.role === "creator" ? { creatorUserId: req.user!.id } : {}),
        })) || {
          ...updated,
          threadId,
        };

      const brandInbox = await store.findMessageByThread(booking.brandUserId, threadId);
      if (brandInbox) {
        await store.updateMessage(brandInbox.id, {
          preview:
            body.status === "accepted"
              ? `${booking.creatorName || "Creator"} accepted your ${typeLabel.toLowerCase()} booking for ${booking.deliverable}.`
              : `${booking.creatorName || "Creator"} declined your ${typeLabel.toLowerCase()} booking for ${booking.deliverable}.`,
          campaign: booking.deliverable,
          time: "now",
          unread: 1,
          bookingId: booking.id,
          category: "campaigns",
        });
      }

      const creator = await store.findCreator(booking.creatorId);
      if (creator?.userId) {
        const creatorInbox = await store.findMessageByThread(creator.userId, threadId);
        if (creatorInbox) {
          await store.updateMessage(creatorInbox.id, {
            preview:
              body.status === "accepted"
                ? `You accepted ${booking.brandName || "Brand"}'s ${typeLabel.toLowerCase()} booking.`
                : `You declined ${booking.brandName || "Brand"}'s ${typeLabel.toLowerCase()} booking.`,
            campaign: `${booking.brandName || "Brand"} · ${booking.deliverable}`,
            time: "now",
            unread: 0,
            bookingId: booking.id,
            category: "campaigns",
          });
        }

        const workId = `book-${booking.id}`;
        const existing = (await store.listWorkItems(creator.userId)).find(
          (item) => item.campaignId === booking.id || item.id === workId,
        );
        const patch = {
          status: body.status === "accepted" ? "Confirmed" : "Declined",
          progress: body.status === "accepted" ? 35 : 100,
          bucket: (body.status === "accepted" ? "active" : "completed") as
            | "active"
            | "applications"
            | "completed",
          threadId,
          brandUserId: booking.brandUserId,
          needsAccept: false,
        };
        if (existing) {
          await store.updateWorkItem(existing.id, patch);
        } else if (body.status === "accepted") {
          await store.createWorkItem({
            id: workId,
            creatorUserId: creator.userId,
            brand: booking.brandName || "Brand",
            title: `${booking.deliverable} · ${typeLabel}`,
            status: "Confirmed",
            progress: 35,
            color: "#d7f28f",
            due: booking.date,
            bucket: "active",
            campaignId: booking.id,
            brandUserId: booking.brandUserId,
            threadId,
          });
        }
      }
    }

    if (body.status === "completed") {
      const creator = await store.findCreator(booking.creatorId);
      if (creator?.userId) {
        const workId = `book-${booking.id}`;
        const existing = (await store.listWorkItems(creator.userId)).find(
          (item) => item.campaignId === booking.id || item.id === workId,
        );
        if (existing) {
          await store.updateWorkItem(existing.id, {
            status: "Delivered",
            progress: 100,
            bucket: "completed",
          });
        } else {
          await store.createWorkItem({
            id: workId,
            creatorUserId: creator.userId,
            brand: booking.brandName || "Brand",
            title: `${booking.deliverable} · ${typeLabel}`,
            status: "Delivered",
            progress: 100,
            color: "#d7f28f",
            due: booking.date,
            bucket: "completed",
            campaignId: booking.id,
          });
        }
        await store.createTransaction({
          id: nanoid(),
          creatorUserId: creator.userId,
          name: booking.brandName || "Brand",
          desc: `${booking.deliverable} payout`,
          amount: `+₹${booking.price.toLocaleString("en-IN")}`,
          status: "Paid",
          createdAt: new Date().toISOString(),
        });
      }
      await store.createMessage({
        id: nanoid(),
        userId: booking.brandUserId,
        peerCreatorId: booking.creatorId,
        preview: `Booking ${booking.id} marked complete for ${booking.deliverable}.`,
        campaign: booking.deliverable,
        time: "now",
        unread: 0,
        category: "campaigns",
      });
    }

    return ok(res, { booking: responseBooking });
  } catch (error) {
    return fail(res, error);
  }
});
