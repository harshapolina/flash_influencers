import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import {
  geocodePlace,
  placesStatus,
  reversePlace,
  searchPlaces,
} from "../services/places.js";
import { fail, ok } from "../utils/http.js";

export const placesRouter = Router();
placesRouter.use(requireAuth);

placesRouter.get("/", async (req, res) => {
  try {
    const q = String(req.query.q || "").trim();
    if (q.length < 2) return ok(res, { places: [], provider: "none" });
    const result = await searchPlaces(q);
    return ok(res, result);
  } catch (error) {
    return fail(res, error, 502);
  }
});

placesRouter.get("/reverse", async (req, res) => {
  try {
    const lat = Number(req.query.lat);
    const lon = Number(req.query.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
      return fail(res, new Error("A map position is required"));
    }
    const place = await reversePlace(lat, lon);
    return ok(res, { place });
  } catch (error) {
    return fail(res, error, 502);
  }
});

placesRouter.get("/geocode", async (req, res) => {
  try {
    const q = String(req.query.q || "").trim();
    if (q.length < 2) return fail(res, new Error("Location query required"), 400);
    const place = await geocodePlace(q);
    return ok(res, { place });
  } catch (error) {
    return fail(res, error, 502);
  }
});

placesRouter.get("/status", async (_req, res) => {
  return ok(res, placesStatus());
});
