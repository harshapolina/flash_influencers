import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import { fail, ok } from "../utils/http.js";

export const placesRouter = Router();
placesRouter.use(requireAuth);

const NOMINATIM = "https://nominatim.openstreetmap.org";
const headers = {
  Accept: "application/json",
  // Nominatim asks for an identifying User-Agent; keep personal details out of it.
  "User-Agent": "Orbitly/1.0 (creator-marketing app)",
};

type NominatimPlace = {
  place_id: number;
  display_name: string;
  lat: string;
  lon: string;
  address?: Record<string, string>;
};

function present(place: NominatimPlace) {
  const address = place.address || {};
  const city =
    address.city ||
    address.town ||
    address.village ||
    address.suburb ||
    address.hamlet ||
    address.county ||
    "";
  const region = address.state || address.region || "";
  const country = address.country || "";
  // Neighbourhood-level name, e.g. "Gachibowli", for an exact but short label.
  const area =
    address.suburb ||
    address.neighbourhood ||
    address.quarter ||
    address.city_district ||
    address.residential ||
    "";
  const street = address.road || address.pedestrian || "";
  return {
    id: place.place_id,
    label: place.display_name,
    area: area && area !== city ? area : "",
    street,
    city,
    region,
    country,
    lat: Number(place.lat),
    lon: Number(place.lon),
  };
}

placesRouter.get("/", async (req, res) => {
  try {
    const q = String(req.query.q || "").trim();
    if (q.length < 2) return ok(res, { places: [] });
    const url = `${NOMINATIM}/search?format=jsonv2&addressdetails=1&limit=8&q=${encodeURIComponent(q)}`;
    const response = await fetch(url, { headers });
    if (!response.ok) return fail(res, new Error("Place search is unavailable"), 502);
    const data = (await response.json()) as NominatimPlace[];
    return ok(res, { places: data.map(present) });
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
    const url = `${NOMINATIM}/reverse?format=jsonv2&addressdetails=1&lat=${lat}&lon=${lon}`;
    const response = await fetch(url, { headers });
    if (!response.ok) return fail(res, new Error("Could not read that location"), 502);
    const data = (await response.json()) as NominatimPlace;
    return ok(res, { place: present(data) });
  } catch (error) {
    return fail(res, error, 502);
  }
});

placesRouter.get("/ip", async (req, res) => {
  try {
    const forwarded = String(req.headers["x-forwarded-for"] || "")
      .split(",")[0]
      .trim();
    const rawIp =
      String(req.query.ip || "").trim() ||
      forwarded ||
      req.socket.remoteAddress ||
      "";
    const ip = rawIp.replace(/^::ffff:/, "");
    const lookup =
      ip && ip !== "::1" && ip !== "127.0.0.1"
        ? `https://ipapi.co/${encodeURIComponent(ip)}/json/`
        : "https://ipapi.co/json/";
    const response = await fetch(lookup, {
      headers: { Accept: "application/json", "User-Agent": headers["User-Agent"] },
    });
    if (!response.ok) return fail(res, new Error("IP location is unavailable"), 502);
    const data = (await response.json()) as {
      error?: boolean;
      reason?: string;
      city?: string;
      region?: string;
      country_name?: string;
      latitude?: number;
      longitude?: number;
      ip?: string;
    };
    if (data.error) return fail(res, new Error(data.reason || "IP location failed"), 502);
    const city = data.city || "";
    const region = data.region || "";
    const country = data.country_name || "";
    const lat = Number(data.latitude);
    const lon = Number(data.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
      return fail(res, new Error("Could not resolve IP location"), 502);
    }
    const label = [city, region, country].filter(Boolean).join(", ");
    return ok(res, {
      place: {
        id: 0,
        label: label || `${lat.toFixed(4)}, ${lon.toFixed(4)}`,
        city,
        region,
        country,
        lat,
        lon,
        source: "ip",
        ip: data.ip || ip,
      },
    });
  } catch (error) {
    return fail(res, error, 502);
  }
});
