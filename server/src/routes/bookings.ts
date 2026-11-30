import { Router } from "express";
import { randomInt } from "node:crypto";
import { nanoid } from "nanoid";
import { z } from "zod";
import { config } from "../config.js";
import { store } from "../db/store.js";
import type { Booking, CreatorAvailability } from "../db/types.js";
import { requireAuth, type AuthedRequest } from "../middleware/auth.js";
import { computeRoute, type RouteResult } from "../services/directions.js";
import { haversineKm } from "../services/geo.js";
import { notifyBrandOfBooking } from "../services/notify.js";
import { geocodePlace } from "../services/places.js";
import { hashOtp } from "../utils/crypto.js";
import { fail, ok } from "../utils/http.js";

const BRAND_NOTIFY_THROTTLE_MS = 90_000;
const ARRIVAL_RADIUS_M = 100;
const TRACKING_STATUSES = ["accepted", "on_the_way", "nearby", "arrived", "in_progress"] as const;

function routePayload(booking: Booking, route?: RouteResult | null) {
  if (route) {
    return {
      distanceMeters: route.distanceMeters,
      durationSeconds: route.durationSeconds,
      distanceText: route.distanceText,
      durationText: route.durationText,
      polyline: route.polyline || "",
      provider: route.provider,
      updatedAt: new Date().toISOString(),
    };
  }
  if (booking.routeDistanceMeters != null) {
    return {
      distanceMeters: booking.routeDistanceMeters,
      durationSeconds: booking.routeDurationSeconds || 0,
      distanceText: booking.routeDistanceText || "",
      durationText: booking.routeDurationText || "",
      polyline: booking.routePolyline || "",
      provider: booking.routePolyline ? "google-routes" : "haversine",
      updatedAt: booking.routeUpdatedAt || null,
    };
  }
  return null;
}

async function refreshRoute(booking: Booking, lat: number, lon: number) {
  if (
    typeof booking.destinationLat !== "number" ||
    typeof booking.destinationLon !== "number"
  ) {
    return null;
  }
  const route = await computeRoute(
    { lat, lon },
    { lat: booking.destinationLat, lon: booking.destinationLon },
  );
  return route;
}

function shouldNotifyBrand(booking: Booking, route: RouteResult | null, force = false) {
  if (force) return true;
  const last = booking.lastBrandNotifyAt
    ? new Date(booking.lastBrandNotifyAt).getTime()
    : 0;
  if (Date.now() - last >= BRAND_NOTIFY_THROTTLE_MS) return true;
  if (route && route.distanceMeters <= 200) {
    // Arriving — always notify once throttle allows a shorter window
    return Date.now() - last >= 45_000;
  }
  return false;
}

export const bookingsRouter = Router();

bookingsRouter.use(requireAuth);

function parseLeadDays(leadTime?: string) {
  const match = (leadTime || "3 days").match(/(\d+)/);
  return match ? Number(match[1]) : 3;
}

function weekdayNumber(date: Date) {
  const day = date.getDay();
  return day === 0 ? 7 : day;
}

function parseBookingDate(dateLabel: string, bookingType: string) {
  if (bookingType === "instant") {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return today;
  }
  const parsed = new Date(`${dateLabel} ${new Date().getFullYear()}`);
  if (!Number.isNaN(parsed.getTime())) {
    parsed.setHours(0, 0, 0, 0);
    return parsed;
  }
  const fallback = new Date();
  fallback.setHours(0, 0, 0, 0);
  return fallback;
}

function validateAgainstAvailability(
  bookingType: "instant" | "scheduled",
  dateLabel: string,
  availability?: CreatorAvailability,
  creatorAvailable?: boolean,
) {
  if (bookingType === "instant") {
    if (!creatorAvailable) throw new Error("Creator is not available for instant booking");
    if (availability && !availability.sameDay) {
      throw new Error("Creator does not accept same-day bookings");
    }
    if (availability?.workingDays?.length) {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      if (!availability.workingDays.includes(weekdayNumber(today))) {
        throw new Error("Creator is not working today — try a scheduled booking");
      }
    }
    return;
  }

  if (!availability) return;
  const target = parseBookingDate(dateLabel, bookingType);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const lead = parseLeadDays(availability.leadTime);
  const minDate = new Date(today);
  minDate.setDate(minDate.getDate() + lead);
  if (target < minDate) {
    throw new Error(`This creator needs at least ${availability.leadTime} notice`);
  }
  if (availability.workingDays?.length && !availability.workingDays.includes(weekdayNumber(target))) {
    throw new Error("Selected date is outside the creator’s working days");
  }
}

async function bookingsForUser(userId: string, role: "brand" | "creator") {
  if (role === "brand") {
    return store.listBookings({ brandUserId: userId });
  }
  const linked = await store.findCreatorByUserId(userId);
  if (!linked) return [] as Booking[];
  return store.listBookings({ creatorId: linked.id });
}

/** Creators never receive the plaintext start PIN. */
function publicBooking(booking: Booking, role: "brand" | "creator"): Booking {
  if (role === "brand") {
    const { startOtpHash: _hash, ...rest } = booking;
    return rest as Booking;
  }
  const { startOtpHash: _h, startOtpCode: _c, ...rest } = booking;
  return rest as Booking;
}

function issueStartPin() {
  const code = String(randomInt(100000, 999999));
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
  return {
    code,
    expiresAt,
    startOtpHash: hashOtp(code),
    startOtpExpiresAt: expiresAt,
    startOtpCode: code,
  };
}

/** Ensure brand + creator both have an inbox row for this booking chat. */
async function ensureBookingChat(booking: Booking) {
  const threadId = booking.threadId || `thread-book-${booking.id}`;
  const creator = await store.findCreator(booking.creatorId);
  const creatorUserId = creator?.userId;
  const brand = await store.findUserById(booking.brandUserId);

  if (!booking.threadId) {
    await store.updateBooking(booking.id, { threadId });
  }

  const brandInbox = await store.findMessageByThread(booking.brandUserId, threadId);
  if (!brandInbox) {
    await store.createMessage({
      id: nanoid(),
      userId: booking.brandUserId,
      peerUserId: creatorUserId,
      peerCreatorId: booking.creatorId,
      peerName: booking.creatorName || creator?.name || "Creator",
      peerImage: creator?.image || "",
      preview: `Chat opened for ${booking.deliverable}.`,
      campaign: booking.deliverable,
      time: "now",
      unread: 0,
      category: "campaigns",
      threadId,
      bookingId: booking.id,
    });
  }

  if (creatorUserId) {
    const creatorInbox = await store.findMessageByThread(creatorUserId, threadId);
    if (!creatorInbox) {
      await store.createMessage({
        id: nanoid(),
        userId: creatorUserId,
        peerUserId: booking.brandUserId,
        peerName: booking.brandName || brand?.name || "Brand",
        peerImage: brand?.avatarUrl || "",
        preview: `${booking.brandName || brand?.name || "Brand"} opened chat for ${booking.deliverable}.`,
        campaign: booking.deliverable,
        time: "now",
        unread: 1,
        category: "campaigns",
        threadId,
        bookingId: booking.id,
      });
    }
  }

  return { ...booking, threadId };
}

bookingsRouter.get("/", async (req: AuthedRequest, res) => {
  try {
    await store.expireStalePendingBookings();
    const bookings = await bookingsForUser(req.user!.id, req.user!.role);
    return ok(res, {
      bookings: bookings.map((b) => publicBooking(b, req.user!.role)),
    });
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
        destinationLat: z.number().min(-90).max(90).optional(),
        destinationLon: z.number().min(-180).max(180).optional(),
        destinationBuilding: z.string().max(120).optional(),
        destinationFloor: z.string().max(40).optional(),
        destinationLandmark: z.string().max(120).optional(),
        bookingType: z.enum(["instant", "scheduled"]).default("scheduled"),
        brief: z.string().max(500).optional(),
        multiplier: z.number().positive().optional().default(1),
      })
      .parse(req.body);

    const creator = await store.findCreator(body.creatorId);
    if (!creator) return fail(res, new Error("Creator not found"), 404);

    try {
      validateAgainstAvailability(
        body.bookingType,
        body.date,
        creator.availability,
        creator.available,
      );
    } catch (error) {
      return fail(res, error, 400);
    }

    const subtotal = Math.round(creator.priceValue * (body.multiplier || 1));
    const fee = Math.round(subtotal * config.platformFeeRate);
    const total = body.price ?? subtotal + fee;
    const typeLabel = body.bookingType === "instant" ? "Instant" : "Scheduled";
    const bookingId = `ORB-${nanoid(5).toUpperCase()}`;
    const threadId = `thread-book-${bookingId}`;

    let destinationLat = body.destinationLat;
    let destinationLon = body.destinationLon;
    // Prefer coords from client when provided; otherwise geocode the place label.
    if (destinationLat == null || destinationLon == null) {
      try {
        const place = await geocodePlace(body.location);
        destinationLat = place.lat;
        destinationLon = place.lon;
      } catch {
        /* destination map pin optional if geocode fails */
      }
    }

    const booking: Booking = {
      id: bookingId,
      brandUserId: req.user!.id,
      creatorId: body.creatorId,
      deliverable: body.deliverable,
      price: total,
      date: body.date,
      time: body.time,
      location: body.location,
      destinationLat,
      destinationLon,
      destinationBuilding: body.destinationBuilding,
      destinationFloor: body.destinationFloor,
      destinationLandmark: body.destinationLandmark,
      bookingType: body.bookingType,
      brief: body.brief?.trim() || undefined,
      status: "pending",
      brandName: req.user!.name,
      creatorName: creator.name,
      createdAt: new Date().toISOString(),
      threadId,
      trackingActive: false,
      paymentStatus: "unpaid",
      expiresAt:
        body.bookingType === "instant"
          ? new Date(Date.now() + 30 * 60 * 1000).toISOString()
          : undefined,
    };

    await store.createBooking(booking);
    const withChat = await ensureBookingChat(booking);

    if (creator.userId) {
      const creatorInbox = await store.findMessageByThread(creator.userId, withChat.threadId!);
      if (creatorInbox) {
        await store.updateMessage(creatorInbox.id, {
          preview: `${req.user!.name} sent a ${typeLabel.toLowerCase()} request for ${body.deliverable} on ${body.date}${body.time ? ` · ${body.time}` : ""}.`,
          campaign: `${req.user!.name} · ${body.deliverable}`,
          time: "now",
          unread: 1,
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
        due: body.date,
        bucket: "applications",
        campaignId: booking.id,
        threadId: withChat.threadId,
        brandUserId: req.user!.id,
      });
    }

    return ok(res, { booking: publicBooking(withChat, "brand") }, 201);
  } catch (error) {
    return fail(res, error);
  }
});

bookingsRouter.get("/:id/tracking", async (req: AuthedRequest, res) => {
  try {
    let booking = await store.findBooking(req.params.id);
    if (!booking) return fail(res, new Error("Booking not found"), 404);
    const linked =
      req.user!.role === "creator" ? await store.findCreatorByUserId(req.user!.id) : null;
    const allowed =
      (req.user!.role === "brand" && booking.brandUserId === req.user!.id) ||
      (linked && linked.id === booking.creatorId);
    if (!allowed) return fail(res, new Error("Not your booking"), 403);

    if (
      !booking.threadId &&
      ["accepted", "on_the_way", "nearby", "arrived", "in_progress", "pending"].includes(
        booking.status,
      )
    ) {
      booking = await ensureBookingChat(booking);
    }

    const elapsedMinutes =
      booking.startedAt != null
        ? Math.max(0, Math.round((Date.now() - new Date(booking.startedAt).getTime()) / 60000))
        : 0;

    let route = routePayload(booking);
    // Fresh route when live point exists and cached route is stale (>45s)
    const stale =
      !booking.routeUpdatedAt ||
      Date.now() - new Date(booking.routeUpdatedAt).getTime() > 45_000;
    if (stale && booking.lastLocation && booking.status === "in_progress") {
      const fresh = await refreshRoute(
        booking,
        booking.lastLocation.lat,
        booking.lastLocation.lon,
      );
      if (fresh) {
        booking =
          (await store.updateBooking(booking.id, {
            routeDistanceMeters: fresh.distanceMeters,
            routeDurationSeconds: fresh.durationSeconds,
            routeDistanceText: fresh.distanceText,
            routeDurationText: fresh.durationText,
            routePolyline: fresh.polyline,
            routeUpdatedAt: new Date().toISOString(),
          })) || booking;
        route = routePayload(booking, fresh);
      }
    }

    return ok(res, {
      booking: publicBooking(booking, req.user!.role),
      tracking: {
        status: booking.status,
        lastLocation: booking.lastLocation || null,
        trail: booking.locationTrail || [],
        startedAt: booking.startedAt || null,
        elapsedMinutes,
        startOtpCode: req.user!.role === "brand" ? booking.startOtpCode || null : null,
        startOtpExpiresAt: booking.startOtpExpiresAt || null,
        route,
      },
    });
  } catch (error) {
    return fail(res, error);
  }
});

bookingsRouter.post("/:id/journey/start", async (req: AuthedRequest, res) => {
  try {
    if (req.user!.role !== "creator") return fail(res, new Error("Creators only"), 403);
    const body = z
      .object({
        lat: z.number().min(-90).max(90).optional(),
        lon: z.number().min(-180).max(180).optional(),
      })
      .parse(req.body || {});
    const booking = await store.findBooking(req.params.id);
    if (!booking) return fail(res, new Error("Booking not found"), 404);
    const linked = await store.findCreatorByUserId(req.user!.id);
    if (!linked || linked.id !== booking.creatorId) {
      return fail(res, new Error("Not your booking"), 403);
    }
    if (booking.status !== "accepted") {
      return fail(res, new Error("Start journey only after the booking is accepted"), 400);
    }
    if (
      typeof booking.destinationLat !== "number" ||
      typeof booking.destinationLon !== "number"
    ) {
      return fail(res, new Error("Booking has no confirmed destination coordinates"), 400);
    }

    const now = new Date().toISOString();
    const patch: Partial<Booking> = {
      status: "on_the_way",
      journeyStartedAt: now,
      trackingActive: true,
    };
    let route: RouteResult | null = null;
    if (typeof body.lat === "number" && typeof body.lon === "number") {
      const point = {
        lat: body.lat,
        lon: body.lon,
        at: now,
        byRole: "creator" as const,
      };
      patch.lastLocation = point;
      patch.locationTrail = [...(booking.locationTrail || []), point].slice(-40);
      route = await refreshRoute(booking, body.lat, body.lon);
      if (route) {
        patch.routeDistanceMeters = route.distanceMeters;
        patch.routeDurationSeconds = route.durationSeconds;
        patch.routeDistanceText = route.distanceText;
        patch.routeDurationText = route.durationText;
        patch.routePolyline = route.polyline;
        patch.routeUpdatedAt = now;
      }
    }

    const updated = await store.updateBooking(booking.id, patch);
    if (!updated) return fail(res, new Error("Unable to start journey"), 500);
    const name = booking.creatorName || "Creator";
    await notifyBrandOfBooking(
      updated,
      `${name} is on the way`,
      `${name} started travelling to ${booking.location}.`,
      "location",
    );
    return ok(res, {
      booking: publicBooking(updated, "creator"),
      route: routePayload(updated, route),
    });
  } catch (error) {
    return fail(res, error);
  }
});

bookingsRouter.post("/:id/arrive", async (req: AuthedRequest, res) => {
  try {
    if (req.user!.role !== "creator") return fail(res, new Error("Creators only"), 403);
    const body = z
      .object({
        lat: z.number().min(-90).max(90).optional(),
        lon: z.number().min(-180).max(180).optional(),
        manual: z.boolean().optional().default(false),
      })
      .parse(req.body || {});
    const booking = await store.findBooking(req.params.id);
    if (!booking) return fail(res, new Error("Booking not found"), 404);
    const linked = await store.findCreatorByUserId(req.user!.id);
    if (!linked || linked.id !== booking.creatorId) {
      return fail(res, new Error("Not your booking"), 403);
    }
    if (!["on_the_way", "nearby", "accepted"].includes(booking.status)) {
      return fail(res, new Error("Arrival is not available for this booking state"), 400);
    }

    if (
      !body.manual &&
      typeof body.lat === "number" &&
      typeof body.lon === "number" &&
      typeof booking.destinationLat === "number" &&
      typeof booking.destinationLon === "number"
    ) {
      const meters =
        haversineKm(
          { lat: body.lat, lon: body.lon },
          { lat: booking.destinationLat, lon: booking.destinationLon },
        ) * 1000;
      if (meters > ARRIVAL_RADIUS_M * 2.5) {
        return fail(
          res,
          new Error(
            `You appear ~${Math.round(meters)} m away. Move closer or confirm arrival manually.`,
          ),
          400,
        );
      }
    }

    const pin = issueStartPin();
    const now = new Date().toISOString();
    const updated = await store.updateBooking(booking.id, {
      status: "arrived",
      arrivedAt: now,
      trackingActive: false,
      startOtpHash: pin.startOtpHash,
      startOtpExpiresAt: pin.expiresAt,
      startOtpCode: pin.code,
      lastBrandNotifyAt: now,
    });
    if (!updated) return fail(res, new Error("Unable to confirm arrival"), 500);
    const name = booking.creatorName || "Creator";
    await notifyBrandOfBooking(
      updated,
      `${name} has arrived — share OTP`,
      `${name} is at ${booking.location}. Share start PIN ${pin.code} to begin.`,
      "arrived",
    );
    return ok(res, {
      booking: publicBooking(updated, "creator"),
      codeIssuedToBrand: true,
    });
  } catch (error) {
    return fail(res, error);
  }
});

bookingsRouter.post("/:id/location", async (req: AuthedRequest, res) => {
  try {
    const body = z
      .object({
        lat: z.number().min(-90).max(90),
        lon: z.number().min(-180).max(180),
        accuracy: z.number().positive().optional(),
      })
      .parse(req.body);
    const booking = await store.findBooking(req.params.id);
    if (!booking) return fail(res, new Error("Booking not found"), 404);
    const linked =
      req.user!.role === "creator" ? await store.findCreatorByUserId(req.user!.id) : null;
    const allowed =
      (req.user!.role === "brand" && booking.brandUserId === req.user!.id) ||
      (linked && linked.id === booking.creatorId);
    if (!allowed) return fail(res, new Error("Not your booking"), 403);
    if (!TRACKING_STATUSES.includes(booking.status as (typeof TRACKING_STATUSES)[number])) {
      return fail(res, new Error("Tracking only during active journey bookings"), 400);
    }
    if (booking.status === "in_progress" || booking.status === "arrived") {
      return fail(res, new Error("Travel tracking stopped for this booking"), 400);
    }

    const point = {
      lat: body.lat,
      lon: body.lon,
      at: new Date().toISOString(),
      byRole: req.user!.role as "brand" | "creator",
    };
    const trail = [...(booking.locationTrail || []), point].slice(-40);

    const route =
      req.user!.role === "creator" ? await refreshRoute(booking, body.lat, body.lon) : null;

    const patch: Partial<Booking> = {
      lastLocation: point,
      locationTrail: trail,
      locationAccuracyM: body.accuracy,
      trackingActive: true,
    };
    if (route) {
      patch.routeDistanceMeters = route.distanceMeters;
      patch.routeDurationSeconds = route.durationSeconds;
      patch.routeDistanceText = route.distanceText;
      patch.routeDurationText = route.durationText;
      patch.routePolyline = route.polyline;
      patch.routeUpdatedAt = new Date().toISOString();
    }

    let notified = false;
    if (
      req.user!.role === "creator" &&
      typeof booking.destinationLat === "number" &&
      typeof booking.destinationLon === "number"
    ) {
      const meters =
        haversineKm(
          { lat: body.lat, lon: body.lon },
          { lat: booking.destinationLat, lon: booking.destinationLon },
        ) * 1000;
      if (meters <= ARRIVAL_RADIUS_M && booking.status !== "nearby" && booking.status !== "arrived") {
        patch.status = "nearby";
        if (shouldNotifyBrand(booking, route, true)) {
          const name = booking.creatorName || "Creator";
          await notifyBrandOfBooking(
            booking,
            `${name} is nearby`,
            `${name} is within ${Math.round(meters)} m of ${booking.location}.`,
            "location",
          );
          patch.lastBrandNotifyAt = new Date().toISOString();
          notified = true;
        }
      } else if (
        ["accepted", "on_the_way", "nearby"].includes(booking.status) &&
        route &&
        shouldNotifyBrand(booking, route)
      ) {
        const name = booking.creatorName || "Creator";
        await notifyBrandOfBooking(
          booking,
          `${name} en route`,
          `${name} is ${route.distanceText} away · ETA ${route.durationText}.`,
          "location",
        );
        patch.lastBrandNotifyAt = new Date().toISOString();
        notified = true;
      }
    }

    const updated = await store.updateBooking(booking.id, patch);
    return ok(res, {
      booking: publicBooking(updated || booking, req.user!.role),
      point,
      route: routePayload(updated || booking, route),
      notified,
    });
  } catch (error) {
    return fail(res, error);
  }
});

bookingsRouter.post("/:id/start-otp", async (req: AuthedRequest, res) => {
  try {
    if (req.user!.role !== "brand") return fail(res, new Error("Brands only"), 403);
    const booking = await store.findBooking(req.params.id);
    if (!booking) return fail(res, new Error("Booking not found"), 404);
    if (booking.brandUserId !== req.user!.id) return fail(res, new Error("Not your booking"), 403);
    if (!["accepted", "on_the_way", "nearby", "arrived"].includes(booking.status)) {
      return fail(res, new Error("Start OTP is only available before collaboration starts"), 400);
    }
    const pin = issueStartPin();
    const updated = await store.updateBooking(booking.id, {
      startOtpHash: pin.startOtpHash,
      startOtpExpiresAt: pin.expiresAt,
      startOtpCode: pin.code,
      startOtpAttempts: 0,
    });
    if (!updated) return fail(res, new Error("Unable to issue start OTP"), 500);
    await store.createMessage({
      id: nanoid(),
      userId: booking.brandUserId,
      peerCreatorId: booking.creatorId,
      preview: `Start PIN ${pin.code} for ${booking.deliverable}. Share it with the creator on-site.`,
      campaign: booking.deliverable,
      time: "now",
      unread: 0,
      category: "campaigns",
      bookingId: booking.id,
    });
    return ok(res, {
      booking: publicBooking(updated, "brand"),
      code: pin.code,
      expiresAt: pin.expiresAt,
    });
  } catch (error) {
    return fail(res, error);
  }
});

bookingsRouter.post("/:id/verify-start", async (req: AuthedRequest, res) => {
  try {
    if (req.user!.role !== "creator") return fail(res, new Error("Creators only"), 403);
    const body = z.object({ code: z.string().min(4).max(8) }).parse(req.body);
    const booking = await store.findBooking(req.params.id);
    if (!booking) return fail(res, new Error("Booking not found"), 404);
    const linked = await store.findCreatorByUserId(req.user!.id);
    if (!linked || linked.id !== booking.creatorId) {
      return fail(res, new Error("Not your booking"), 403);
    }
    if (!["accepted", "on_the_way", "nearby", "arrived"].includes(booking.status)) {
      return fail(res, new Error("Booking is not ready to start"), 400);
    }
    if (!booking.startOtpHash || !booking.startOtpExpiresAt) {
      return fail(res, new Error("Brand has not generated a start OTP yet"), 400);
    }
    if (new Date(booking.startOtpExpiresAt).getTime() < Date.now()) {
      return fail(res, new Error("Start OTP expired — ask the brand to generate a new one"), 400);
    }
    if ((booking.startOtpAttempts || 0) >= 5) {
      return fail(res, new Error("Too many invalid OTP attempts. Ask the brand for a new PIN."), 429);
    }
    if (hashOtp(body.code.trim()) !== booking.startOtpHash) {
      const bumped = await store.incrementStartOtpAttempts(booking.id, 5);
      if (!bumped) {
        return fail(res, new Error("Too many invalid OTP attempts. Ask the brand for a new PIN."), 429);
      }
      return fail(res, new Error("Invalid start OTP"), 400);
    }
    const startedAt = new Date().toISOString();
    const updated = await store.updateBooking(booking.id, {
      status: "in_progress",
      startedAt,
      trackingActive: false,
      startOtpHash: undefined,
      startOtpExpiresAt: undefined,
      startOtpCode: undefined,
      startOtpAttempts: 0,
    });
    if (!updated) return fail(res, new Error("Unable to start booking"), 500);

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
    const name = booking.creatorName || "Creator";
    await notifyBrandOfBooking(
      updated,
      `${name} started collaboration`,
      `${name} verified the start PIN for ${booking.deliverable}. Travel tracking has stopped.`,
      "started",
    );
    return ok(res, { booking: publicBooking(updated, "creator") });
  } catch (error) {
    return fail(res, error);
  }
});

bookingsRouter.patch("/:id", async (req: AuthedRequest, res) => {
  try {
    const body = z
      .object({
        status: z.enum(["accepted", "rejected", "completed", "cancelled"]),
      })
      .parse(req.body);

    const booking = await store.findBooking(req.params.id);
    if (!booking) return fail(res, new Error("Booking not found"), 404);

    // Enforce server-side request expiration before any transition.
    if (
      booking.status === "pending" &&
      booking.expiresAt &&
      new Date(booking.expiresAt).getTime() < Date.now()
    ) {
      await store.updateBooking(booking.id, { status: "expired" });
      return fail(res, new Error("This booking request has expired"), 400);
    }

    if (req.user!.role === "creator") {
      const linked = await store.findCreatorByUserId(req.user!.id);
      if (!linked || linked.id !== booking.creatorId) {
        return fail(res, new Error("Not your booking"), 403);
      }
      if (!["accepted", "rejected"].includes(body.status)) {
        return fail(res, new Error("Creators can only accept or reject"), 400);
      }
      if (booking.status !== "pending") {
        return fail(res, new Error("Booking already reviewed"), 400);
      }
    } else if (req.user!.role === "brand") {
      if (booking.brandUserId !== req.user!.id) {
        return fail(res, new Error("Not your booking"), 403);
      }
      if (body.status === "cancelled") {
        if (!["pending", "accepted"].includes(booking.status)) {
          return fail(res, new Error("Only pending or accepted bookings can be cancelled"), 400);
        }
      } else if (body.status !== "completed") {
        return fail(res, new Error("Brands can only complete or cancel"), 400);
      } else if (
        !["accepted", "on_the_way", "nearby", "arrived", "in_progress"].includes(booking.status)
      ) {
        return fail(res, new Error("Only active bookings can be completed"), 400);
      } else if (
        config.requirePaymentToComplete &&
        booking.paymentStatus !== "paid"
      ) {
        return fail(
          res,
          new Error("Payment required before completing this collaboration"),
          402,
        );
      }
    } else {
      return fail(res, new Error("Unauthorized"), 403);
    }

    const patch: Partial<Booking> = { status: body.status };
    if (body.status === "completed") patch.completedAt = new Date().toISOString();

    let issuedPin: ReturnType<typeof issueStartPin> | null = null;
    let updated: Booking | null = null;

    if (body.status === "accepted") {
      issuedPin = issueStartPin();
      // Atomic accept — prevents double acceptance races.
      updated = await store.acceptBookingIfPending(booking.id, {
        startOtpHash: issuedPin.startOtpHash,
        startOtpExpiresAt: issuedPin.expiresAt,
        startOtpCode: issuedPin.code,
        startOtpAttempts: 0,
      });
      if (!updated) return fail(res, new Error("Booking already reviewed"), 409);
    } else {
      updated = await store.updateBooking(booking.id, patch);
      if (!updated) return fail(res, new Error("Unable to update booking"), 500);
    }

    if (body.status === "accepted") {
      updated = await ensureBookingChat(updated);
    }

    const typeLabel = booking.bookingType === "instant" ? "Instant" : "Scheduled";

    if (body.status === "accepted" || body.status === "rejected") {
      if (body.status === "accepted") {
        await notifyBrandOfBooking(
          updated,
          "Booking accepted — share start PIN",
          `${booking.creatorName || "Creator"} accepted your ${typeLabel.toLowerCase()} booking. Start PIN ${issuedPin?.code} — share it when they arrive.`,
          "accepted",
        );
      } else {
        await notifyBrandOfBooking(
          updated,
          "Booking declined",
          `${booking.creatorName || "Creator"} declined your ${typeLabel.toLowerCase()} booking for ${booking.deliverable}.`,
          "rejected",
        );
      }

      const creator = await store.findCreator(booking.creatorId);
      if (creator?.userId) {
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
        // Earnings become payable only after verified payment — never invent "Paid".
        const payoutStatus = booking.paymentStatus === "paid" ? "Paid" : "Pending settlement";
        await store.createTransaction({
          id: nanoid(),
          creatorUserId: creator.userId,
          name: booking.brandName || "Brand",
          desc: `${booking.deliverable} payout`,
          amount: `+₹${booking.price.toLocaleString("en-IN")}`,
          status: payoutStatus,
          createdAt: new Date().toISOString(),
          campaignId: booking.id,
        });
      }
      await store.createMessage({
        id: nanoid(),
        userId: booking.brandUserId,
        peerCreatorId: booking.creatorId,
        preview:
          booking.paymentStatus === "paid"
            ? `Booking ${booking.id} completed. Payment settled.`
            : `Booking ${booking.id} completed. Payment still required for settlement.`,
        campaign: booking.deliverable,
        time: "now",
        unread: 0,
        category: "campaigns",
      });
    }

    return ok(res, { booking: publicBooking(updated, req.user!.role) });
  } catch (error) {
    return fail(res, error);
  }
});
