import { Router } from "express";
import { nanoid } from "nanoid";
import { z } from "zod";
import { store } from "../db/store.js";
import { requireAuth, type AuthedRequest } from "../middleware/auth.js";
import { fail, ok } from "../utils/http.js";

export const reviewsRouter = Router();
reviewsRouter.use(requireAuth);

reviewsRouter.post("/", async (req: AuthedRequest, res) => {
  try {
    const body = z
      .object({
        bookingId: z.string().min(3),
        rating: z.number().int().min(1).max(5),
        comment: z.string().max(1000).optional(),
      })
      .parse(req.body);

    const booking = await store.findBooking(body.bookingId);
    if (!booking) return fail(res, new Error("Booking not found"), 404);
    if (booking.status !== "completed") {
      return fail(res, new Error("Reviews are only allowed after completion"), 400);
    }

    const isBrand = req.user!.role === "brand" && booking.brandUserId === req.user!.id;
    const linked = req.user!.role === "creator" ? await store.findCreatorByUserId(req.user!.id) : null;
    const isCreator = Boolean(linked && linked.id === booking.creatorId);
    if (!isBrand && !isCreator) return fail(res, new Error("Not your booking"), 403);

    const existing = await store.findReviewByBooking(booking.id, req.user!.id);
    if (existing) return fail(res, new Error("You already reviewed this booking"), 409);

    const creator = await store.findCreator(booking.creatorId);
    const review = await store.createReview({
      id: nanoid(),
      bookingId: booking.id,
      fromUserId: req.user!.id,
      toUserId: isBrand ? creator?.userId : booking.brandUserId,
      toCreatorId: isBrand ? booking.creatorId : undefined,
      rating: body.rating,
      comment: body.comment,
      createdAt: new Date().toISOString(),
    });
    return ok(res, { review }, 201);
  } catch (error) {
    return fail(res, error);
  }
});

reviewsRouter.get("/creator/:creatorId", async (req: AuthedRequest, res) => {
  try {
    const creatorId = Number(req.params.creatorId);
    if (!Number.isFinite(creatorId)) return fail(res, new Error("Invalid creator"), 400);
    const reviews = await store.listReviewsForCreator(creatorId);
    const avg =
      reviews.length === 0
        ? null
        : Math.round((reviews.reduce((s, r) => s + r.rating, 0) / reviews.length) * 10) / 10;
    return ok(res, { reviews, average: avg, count: reviews.length });
  } catch (error) {
    return fail(res, error);
  }
});

reviewsRouter.post("/report", async (req: AuthedRequest, res) => {
  try {
    const body = z
      .object({
        reason: z.string().min(3).max(200),
        details: z.string().max(2000).optional(),
        targetCreatorId: z.number().int().positive().optional(),
        targetUserId: z.string().optional(),
        bookingId: z.string().optional(),
      })
      .parse(req.body);

    if (!body.targetCreatorId && !body.targetUserId && !body.bookingId) {
      return fail(res, new Error("Provide a report target"), 400);
    }

    const report = await store.createReport({
      id: nanoid(),
      reporterUserId: req.user!.id,
      targetCreatorId: body.targetCreatorId,
      targetUserId: body.targetUserId,
      bookingId: body.bookingId,
      reason: body.reason,
      details: body.details,
      status: "open",
      createdAt: new Date().toISOString(),
    });
    return ok(res, { report, message: "Report submitted for moderation review" }, 201);
  } catch (error) {
    return fail(res, error);
  }
});
