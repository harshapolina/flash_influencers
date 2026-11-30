import { Router } from "express";
import { z } from "zod";
import { store } from "../db/store.js";
import type { CreatorProfile } from "../db/types.js";
import { optionalAuth, requireAuth, type AuthedRequest } from "../middleware/auth.js";
import {
  coordsForCity,
  estimateEtaMinutes,
  fuzzForPrivacy,
  haversineKm,
} from "../services/geo.js";
import { compatibilityScore } from "../services/social/sync.js";
import { fail, ok } from "../utils/http.js";

export const creatorsRouter = Router();

function resolveCreatorCoords(creator: CreatorProfile) {
  if (typeof creator.lat === "number" && typeof creator.lon === "number") {
    return { lat: creator.lat, lon: creator.lon };
  }
  if (creator.location?.coordinates?.length === 2) {
    return { lon: creator.location.coordinates[0], lat: creator.location.coordinates[1] };
  }
  return coordsForCity(creator.city);
}

function publicCreator(
  creator: CreatorProfile,
  meta?: { distanceKm?: number; etaMinutes?: number; match?: number | null },
) {
  const { location: _loc, ...rest } = creator;
  const coords = resolveCreatorCoords(creator);
  const approx = coords ? fuzzForPrivacy(coords, 450) : null;
  const social = creator.socialSummary;
  const hasLiveSocial = Boolean(social?.lastSyncedAt || social?.ownershipVerified);
  return {
    ...rest,
    // Live social metrics only when synced; otherwise N/A (never invent engagement).
    followers: hasLiveSocial
      ? social?.followersLabel || creator.followers || "N/A"
      : creator.followers || "N/A",
    followersCount: hasLiveSocial
      ? social?.followersCount ?? creator.followersCount ?? 0
      : creator.followersCount ?? 0,
    engagement: hasLiveSocial ? social?.engagementLabel || "N/A" : "N/A",
    views: hasLiveSocial ? social?.avgViewsLabel || "N/A" : "N/A",
    handle: social?.handle || creator.handle,
    match: meta?.match ?? null,
    socialVerified: Boolean(social?.ownershipVerified),
    socialSummary: social
      ? {
          ownershipVerified: social.ownershipVerified,
          connectionStatus: social.connectionStatus,
          handle: social.handle,
          profileUrl: social.profileUrl,
          lastSyncedAt: social.lastSyncedAt,
          recentThumbnails: social.recentThumbnails || [],
          primaryPlatform: social.primaryPlatform,
        }
      : null,
    // Never expose exact operating coordinates to unaccepted brands.
    lat: undefined,
    lon: undefined,
    location: undefined,
    approxLat: approx?.lat,
    approxLon: approx?.lon,
    operatingArea: creator.locationLabel || creator.city,
    distanceKm: meta?.distanceKm,
    etaMinutes: meta?.etaMinutes,
    serviceRadiusKm: creator.serviceRadiusKm ?? 10,
    instantAvailable: creator.instantAvailable !== false,
  };
}

creatorsRouter.get("/", optionalAuth, async (req: AuthedRequest, res) => {
  try {
    const q = z
      .object({
        query: z.string().optional().default(""),
        category: z.enum(["all", "influencer", "ugc", "affiliate"]).optional().default("all"),
        city: z.string().optional().default("All"),
        niche: z.string().optional().default("For you"),
        minFollowers: z.coerce.number().optional().default(0),
        maxFollowers: z.coerce.number().optional().default(10_000_000),
        availableOnly: z
          .union([z.literal("true"), z.literal("false"), z.boolean()])
          .optional()
          .transform((v) => v === true || v === "true"),
        instantOnly: z
          .union([z.literal("true"), z.literal("false"), z.boolean()])
          .optional()
          .transform((v) => v === true || v === "true"),
        savedOnly: z
          .union([z.literal("true"), z.literal("false"), z.boolean()])
          .optional()
          .transform((v) => v === true || v === "true"),
        sort: z.enum(["match", "followers", "price", "distance"]).optional().default("match"),
        lat: z.coerce.number().min(-90).max(90).optional(),
        lon: z.coerce.number().min(-180).max(180).optional(),
        radiusKm: z.coerce.number().min(0.5).max(100).optional(),
      })
      .parse(req.query);

    const prefs = req.user ? await store.getPrefs(req.user.id) : null;
    const origin =
      typeof q.lat === "number" && typeof q.lon === "number"
        ? { lat: q.lat, lon: q.lon }
        : null;
    const radiusKm = q.radiusKm ?? 25;

    // Prefer Mongo 2dsphere $near when origin provided; fall back to full list + haversine.
    let list =
      origin
        ? await store.findCreatorsNear({
            lon: origin.lon,
            lat: origin.lat,
            radiusKm: Math.max(radiusKm, 50),
            limit: 200,
          })
        : await store.listCreators();
    if (origin && list.length === 0) {
      list = await store.listCreators();
    }
    const search = q.query.trim().toLowerCase();

    const enriched = list
      .map((c) => {
        const coords = resolveCreatorCoords(c);
        const distanceKm =
          origin && coords ? Number(haversineKm(origin, coords).toFixed(2)) : undefined;
        return { creator: c, coords, distanceKm };
      })
      .filter(({ creator: c, distanceKm }) => {
        if (search && !`${c.name} ${c.city} ${c.niche} ${c.handle}`.toLowerCase().includes(search)) {
          return false;
        }
        if (q.savedOnly) {
          const ids = [...(prefs?.likedCreatorIds ?? []), ...(prefs?.savedCreatorIds ?? [])];
          if (!ids.includes(c.id)) return false;
        }
        if (q.category !== "all" && c.category !== q.category) return false;
        if (
          q.city &&
          q.city !== "All" &&
          q.niche !== "Nearby" &&
          !origin &&
          (c.city || "").toLowerCase() !== q.city.toLowerCase()
        ) {
          return false;
        }
        if (q.availableOnly && !(c.available && (c.availability?.sameDay ?? true))) return false;
        if (q.instantOnly && c.instantAvailable === false) return false;
        if ((c.followersCount ?? 0) < q.minFollowers || (c.followersCount ?? 0) > q.maxFollowers) {
          return false;
        }
        if (origin && typeof distanceKm === "number") {
          const creatorRadius = c.serviceRadiusKm ?? 25;
          if (distanceKm > radiusKm) return false;
          if (distanceKm > creatorRadius) return false;
        }
        if (q.niche && q.niche !== "For you") {
          const niche = q.niche.toLowerCase();
          if (niche === "nearby") {
            if (origin && typeof distanceKm === "number") return distanceKm <= radiusKm;
            return ["Mumbai", "Pune"].includes(c.city || "");
          }
          if (niche === "available now") {
            return Boolean(c.available && (c.availability?.sameDay ?? true));
          }
          const tags = Array.isArray(c.tags) ? c.tags : [];
          if (
            !tags.some((t) => String(t).toLowerCase() === niche) &&
            !(c.niche || "").toLowerCase().includes(niche)
          ) {
            return false;
          }
        }
        return true;
      });

    enriched.sort((a, b) => {
      if (q.sort === "distance" || (origin && q.sort === "match")) {
        const da = a.distanceKm ?? Number.POSITIVE_INFINITY;
        const db = b.distanceKm ?? Number.POSITIVE_INFINITY;
        if (da !== db) return da - db;
      }
      if (q.sort === "followers") return b.creator.followersCount - a.creator.followersCount;
      if (q.sort === "price") return a.creator.priceValue - b.creator.priceValue;
      const am = a.creator.socialSummary?.ownershipVerified ? 1 : 0;
      const bm = b.creator.socialSummary?.ownershipVerified ? 1 : 0;
      if (bm !== am) return bm - am;
      return (b.creator.followersCount || 0) - (a.creator.followersCount || 0);
    });

    return ok(res, {
      creators: enriched.map(({ creator, distanceKm }) =>
        publicCreator(creator, {
          distanceKm,
          etaMinutes:
            typeof distanceKm === "number" ? estimateEtaMinutes(distanceKm) : undefined,
          match: compatibilityScore({ creator, preferVerified: true }),
        }),
      ),
      total: enriched.length,
      likedIds: prefs?.likedCreatorIds ?? [],
      savedIds: prefs?.savedCreatorIds ?? [],
      search: origin
        ? { lat: origin.lat, lon: origin.lon, radiusKm }
        : null,
    });
  } catch (error) {
    return fail(res, error);
  }
});

creatorsRouter.get("/me", requireAuth, async (req: AuthedRequest, res) => {
  try {
    if (req.user!.role !== "creator") return fail(res, new Error("Creators only"), 403);
    const creator = await store.findCreatorByUserId(req.user!.id);
    if (!creator) return fail(res, new Error("Creator profile not found"), 404);
    return ok(res, { creator });
  } catch (error) {
    return fail(res, error);
  }
});

creatorsRouter.patch("/me/availability", requireAuth, async (req: AuthedRequest, res) => {
  try {
    if (req.user!.role !== "creator") return fail(res, new Error("Creators only"), 403);
    const body = z
      .object({
        available: z.boolean().optional(),
        sameDay: z.boolean().optional(),
        leadTime: z.string().optional(),
        workingDays: z.array(z.number().int().min(1).max(7)).optional(),
        startTime: z.string().optional(),
        endTime: z.string().optional(),
        instantAvailable: z.boolean().optional(),
        lat: z.number().min(-90).max(90).optional(),
        lon: z.number().min(-180).max(180).optional(),
        locationLabel: z.string().optional(),
        serviceRadiusKm: z.number().min(1).max(100).optional(),
      })
      .parse(req.body);
    const creator = await store.updateCreatorAvailability(req.user!.id, body);
    if (!creator) return fail(res, new Error("Creator profile not found"), 404);
    return ok(res, { creator });
  } catch (error) {
    return fail(res, error);
  }
});

creatorsRouter.patch("/me/location", requireAuth, async (req: AuthedRequest, res) => {
  try {
    if (req.user!.role !== "creator") return fail(res, new Error("Creators only"), 403);
    const body = z
      .object({
        lat: z.number().min(-90).max(90),
        lon: z.number().min(-180).max(180),
        locationLabel: z.string().min(2).optional(),
        serviceRadiusKm: z.number().min(1).max(100).optional(),
        instantAvailable: z.boolean().optional(),
        available: z.boolean().optional(),
      })
      .parse(req.body);
    const creator = await store.updateCreatorLocation(req.user!.id, body);
    if (!creator) return fail(res, new Error("Creator profile not found"), 404);
    return ok(res, { creator });
  } catch (error) {
    return fail(res, error);
  }
});

creatorsRouter.get("/:id/social-metrics", requireAuth, async (req: AuthedRequest, res) => {
  try {
    const id = Number(req.params.id);
    const creator = await store.findCreator(id);
    if (!creator) return fail(res, new Error("Creator not found"), 404);
    const summary = creator.socialSummary || null;
    let media: unknown[] = [];
    if (creator.userId) {
      media = await store.listSocialMediaContent(creator.userId);
    }
    return ok(res, {
      creatorId: id,
      socialSummary: summary,
      metrics: summary
        ? {
            followers: summary.followersCount ?? null,
            engagementRate: summary.engagementRate ?? null,
            avgViews: summary.avgViews ?? null,
            lastSyncedAt: summary.lastSyncedAt ?? null,
            ownershipVerified: summary.ownershipVerified,
            connectionStatus: summary.connectionStatus,
          }
        : null,
      recentMedia: media,
      unavailable: !summary
        ? "No connected social account — metrics not available"
        : null,
    });
  } catch (error) {
    return fail(res, error);
  }
});

creatorsRouter.get("/:id", optionalAuth, async (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const creator = await store.findCreator(id);
  if (!creator) return fail(res, new Error("Creator not found"), 404);
  const prefs = req.user ? await store.getPrefs(req.user.id) : null;
  return ok(res, {
    creator: publicCreator(creator, {
      match: compatibilityScore({ creator, preferVerified: true }),
    }),
    liked: prefs?.likedCreatorIds.includes(id) ?? false,
    saved: prefs?.savedCreatorIds.includes(id) ?? false,
  });
});

creatorsRouter.post("/:id/like", requireAuth, async (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const prefs = await store.toggleArrayId(req.user!.id, "likedCreatorIds", id);
  return ok(res, { likedIds: prefs.likedCreatorIds, liked: prefs.likedCreatorIds.includes(id) });
});

creatorsRouter.post("/:id/save", requireAuth, async (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const prefs = await store.toggleArrayId(req.user!.id, "savedCreatorIds", id);
  return ok(res, { savedIds: prefs.savedCreatorIds, saved: prefs.savedCreatorIds.includes(id) });
});
