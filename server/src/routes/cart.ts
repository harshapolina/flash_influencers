import { Router } from "express";
import { nanoid } from "nanoid";
import { z } from "zod";
import { store } from "../db/store.js";
import type { CartItem } from "../db/types.js";
import { requireAuth, type AuthedRequest } from "../middleware/auth.js";
import { fail, ok } from "../utils/http.js";

export const cartRouter = Router();
cartRouter.use(requireAuth);

const cartItemSchema = z.object({
  creatorId: z.number().int().positive(),
  deliverable: z.string().min(2).max(120),
  price: z.number().positive(),
  date: z.string().min(1),
  time: z.string().optional(),
  location: z.string().min(2),
  destinationLat: z.number().optional(),
  destinationLon: z.number().optional(),
  destinationBuilding: z.string().optional(),
  destinationFloor: z.string().optional(),
  destinationLandmark: z.string().optional(),
  brief: z.string().optional(),
});

cartRouter.get("/", async (req: AuthedRequest, res) => {
  try {
    if (req.user!.role !== "brand") return fail(res, new Error("Brands only"), 403);
    const cart = await store.getCart(req.user!.id);
    const total = cart.items.reduce((sum, item) => sum + item.price, 0);
    return ok(res, { cart, total, count: cart.items.length });
  } catch (error) {
    return fail(res, error);
  }
});

cartRouter.post("/items", async (req: AuthedRequest, res) => {
  try {
    if (req.user!.role !== "brand") return fail(res, new Error("Brands only"), 403);
    const body = cartItemSchema.parse(req.body);
    const creator = await store.findCreator(body.creatorId);
    if (!creator) return fail(res, new Error("Creator not found"), 404);

    const cart = await store.getCart(req.user!.id);
    if (cart.items.some((item) => item.creatorId === body.creatorId && item.date === body.date)) {
      return fail(res, new Error("This creator is already in your cart for that date"), 409);
    }

    const item: CartItem = {
      id: nanoid(10),
      creatorId: body.creatorId,
      creatorName: creator.name,
      creatorImage: creator.image,
      deliverable: body.deliverable,
      price: body.price,
      date: body.date,
      time: body.time,
      location: body.location,
      destinationLat: body.destinationLat,
      destinationLon: body.destinationLon,
      destinationBuilding: body.destinationBuilding,
      destinationFloor: body.destinationFloor,
      destinationLandmark: body.destinationLandmark,
      brief: body.brief,
    };
    const updated = await store.setCartItems(req.user!.id, [...cart.items, item]);
    const total = updated.items.reduce((sum, row) => sum + row.price, 0);
    return ok(res, { cart: updated, item, total, count: updated.items.length }, 201);
  } catch (error) {
    return fail(res, error);
  }
});

cartRouter.patch("/items/:itemId", async (req: AuthedRequest, res) => {
  try {
    if (req.user!.role !== "brand") return fail(res, new Error("Brands only"), 403);
    const body = cartItemSchema.partial().parse(req.body);
    const cart = await store.getCart(req.user!.id);
    const idx = cart.items.findIndex((item) => item.id === req.params.itemId);
    if (idx < 0) return fail(res, new Error("Cart item not found"), 404);
    cart.items[idx] = { ...cart.items[idx], ...body };
    const updated = await store.setCartItems(req.user!.id, cart.items);
    return ok(res, { cart: updated, item: updated.items[idx] });
  } catch (error) {
    return fail(res, error);
  }
});

cartRouter.delete("/items/:itemId", async (req: AuthedRequest, res) => {
  try {
    if (req.user!.role !== "brand") return fail(res, new Error("Brands only"), 403);
    const cart = await store.getCart(req.user!.id);
    const next = cart.items.filter((item) => item.id !== req.params.itemId);
    const updated = await store.setCartItems(req.user!.id, next);
    return ok(res, { cart: updated, count: updated.items.length });
  } catch (error) {
    return fail(res, error);
  }
});

cartRouter.delete("/", async (req: AuthedRequest, res) => {
  try {
    if (req.user!.role !== "brand") return fail(res, new Error("Brands only"), 403);
    const updated = await store.setCartItems(req.user!.id, []);
    return ok(res, { cart: updated, count: 0 });
  } catch (error) {
    return fail(res, error);
  }
});

/** Submit each cart item as an independent pending booking — creators accept separately. */
cartRouter.post("/submit", async (req: AuthedRequest, res) => {
  try {
    if (req.user!.role !== "brand") return fail(res, new Error("Brands only"), 403);
    const cart = await store.getCart(req.user!.id);
    if (!cart.items.length) return fail(res, new Error("Cart is empty"), 400);

    const brandName =
      (typeof req.user!.profile?.brandName === "string" && req.user!.profile.brandName) ||
      req.user!.name ||
      "Brand";

    const bookings = [];
    for (const item of cart.items) {
      const creator = await store.findCreator(item.creatorId);
      if (!creator) continue;
      const booking = await store.createBooking({
        id: `bk_${nanoid(10)}`,
        brandUserId: req.user!.id,
        brandName,
        creatorId: item.creatorId,
        creatorUserId: creator.userId,
        creatorName: creator.name,
        deliverable: item.deliverable,
        price: item.price,
        date: item.date,
        time: item.time,
        location: item.location,
        destinationLat: item.destinationLat,
        destinationLon: item.destinationLon,
        destinationBuilding: item.destinationBuilding,
        destinationFloor: item.destinationFloor,
        destinationLandmark: item.destinationLandmark,
        bookingType: "scheduled",
        mode: "schedule",
        brief: item.brief,
        status: "pending",
        paymentStatus: "unpaid",
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
        createdAt: new Date().toISOString(),
      });
      bookings.push(booking);

      if (creator.userId) {
        await store.createWorkItem({
          id: `book-${booking.id}`,
          creatorUserId: creator.userId,
          brand: brandName,
          title: `${item.deliverable} · Scheduled`,
          status: "New request",
          progress: 5,
          color: "#d7f28f",
          due: item.date,
          bucket: "applications",
          campaignId: booking.id,
          bookingId: booking.id,
          brandUserId: req.user!.id,
          mode: "schedule",
          needsAccept: true,
          pay: `₹${item.price.toLocaleString("en-IN")}`,
          location: item.location,
          brief: item.brief,
        });
        await store.createMessage({
          id: nanoid(),
          userId: creator.userId,
          peerUserId: req.user!.id,
          peerName: brandName,
          preview: `${brandName} sent a scheduled request for ${item.deliverable} on ${item.date}.`,
          campaign: item.deliverable,
          time: "now",
          unread: 1,
          category: "campaigns",
          bookingId: booking.id,
        });
      }
    }

    await store.setCartItems(req.user!.id, []);
    return ok(res, {
      bookings,
      submitted: bookings.length,
      note: "Each creator must accept independently. Payment is required after acceptance.",
    });
  } catch (error) {
    return fail(res, error);
  }
});
